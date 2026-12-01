'use client';

import React, { useState, useEffect, use } from 'react';
import { askConfirm, toast } from '@/lib/ui/feedback';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/Header';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import { formatDate } from '@/lib/utils';
import {
  ListOrdered,
  Plus,
  Play,
  Pause,
  ArrowLeft,
  Mail,
  Users,
  Clock,
  Trash2,
  CheckCircle2,
  Loader2,
  Zap,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Save,
  Send,
  UserPlus,
  UserCheck,
} from 'lucide-react';
import { StarRating } from '@/components/contacts/StarRating';
import { EmailDraftEditor } from '@/components/editor/EmailDraftEditor';
import { useEmailDraft } from '@/components/editor/useEmailDraft';

interface SequenceEmailItem {
  id: string;
  order: number;
  delayDays: number;
  delayHours: number;
  subject: string;
  previewText?: string | null;
  htmlContent: string;
  status: 'ACTIVE' | 'DRAFT';
  sentCount: number;
  openedCount: number;
  clickedCount: number;
}

interface SubscriberItem {
  id: string;
  contactId: string;
  currentStep: number;
  status: 'ACTIVE' | 'COMPLETED' | 'UNSUBSCRIBED';
  nextSendAt?: string | null;
  createdAt: string;
  contact: {
    id: string;
    email: string;
    firstName?: string | null;
    lastName?: string | null;
    status: string;
    engagementScore?: number | null;
  };
}

interface SequenceDetail {
  id: string;
  name: string;
  description?: string | null;
  status: 'ACTIVE' | 'PAUSED';
  createdAt: string;
  emails: SequenceEmailItem[];
  subscribers: SubscriberItem[];
  activeSubscribersCount: number;
  completedSubscribersCount: number;
}

export default function SequenceBuilderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { id } = use(params);

  const [sequence, setSequence] = useState<SequenceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'emails' | 'subscribers'>('emails');

  // Selected email step in editor
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editPreviewText, setEditPreviewText] = useState('');
  const draft = useEmailDraft();
  const [editDelayDays, setEditDelayDays] = useState(0);
  const [editDelayHours, setEditDelayHours] = useState(0);
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'DRAFT'>('ACTIVE');
  const [savingEmail, setSavingEmail] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Queue runner
  const [processingQueue, setProcessingQueue] = useState(false);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);

  // Enroll modal
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [availableContacts, setAvailableContacts] = useState<any[]>([]);
  const [selectedContactToEnroll, setSelectedContactToEnroll] = useState('');
  const [enrolling, setEnrolling] = useState(false);

  useEffect(() => {
    fetchSequence();
  }, [id]);

  const fetchSequence = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/sequences/${id}`);
      const data = await res.json();
      if (data.success && data.data) {
        setSequence(data.data);
        if (data.data.emails && data.data.emails.length > 0 && !selectedEmailId) {
          selectStep(data.data.emails[0]);
        }
      } else {
        toast.error(data.error || 'Failed to load sequence');
      }
    } catch (err) {
      console.error('Error fetching sequence:', err);
    } finally {
      setLoading(false);
    }
  };

  const selectStep = (email: SequenceEmailItem) => {
    setSelectedEmailId(email.id);
    setEditSubject(email.subject);
    setEditPreviewText(email.previewText || '');
    draft.load(email.htmlContent);
    setEditDelayDays(email.delayDays);
    setEditDelayHours(email.delayHours);
    setEditStatus(email.status as 'ACTIVE' | 'DRAFT');
    setSaveSuccess(false);
  };

  const handleSaveStep = async () => {
    if (!selectedEmailId) return;

    const effectiveHtml = draft.html;

    setSavingEmail(true);
    try {
      const res = await fetch(`/api/sequences/${id}/emails/${selectedEmailId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: editSubject.trim(),
          previewText: editPreviewText.trim() || null,
          htmlContent: effectiveHtml,
          delayDays: editDelayDays,
          delayHours: editDelayHours,
          status: editStatus,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 2500);

        // Update local sequence
        setSequence((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            emails: prev.emails.map((e) =>
              e.id === selectedEmailId ? { ...e, ...data.data } : e
            ),
          };
        });
      } else {
        toast.error(data.error || 'Failed to save email step');
      }
    } catch {
      toast.error('Error updating email step');
    } finally {
      setSavingEmail(false);
    }
  };

  const handleAddStep = async () => {
    try {
      const res = await fetch(`/api/sequences/${id}/emails`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: 'Next Email Step',
          previewText: 'Quick update for you',
          htmlContent: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1e293b; line-height: 1.6;">
  <h2 style="font-size: 20px; font-weight: 700; color: #0f172a;">Hey {{firstName}},</h2>
  <p style="font-size: 15px;">Here is the next step in our series.</p>
  <p style="font-size: 15px;">Feel free to reply if you have questions!</p>
  <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
  <p style="font-size: 12px; color: #94a3b8; text-align: center;"><a href="{{unsubscribeUrl}}" style="color: #64748b; text-decoration: underline;">Unsubscribe</a></p>
</div>`,
          delayDays: 1,
          delayHours: 0,
        }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchSequence();
        selectStep(data.data);
      }
    } catch {
      toast.error('Error adding sequence step');
    }
  };

  const handleDeleteStep = async (emailId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await askConfirm({
      title: 'Delete this email step?',
      description: 'It’s removed from the sequence. This can’t be undone.',
      confirmLabel: 'Delete step',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/sequences/${id}/emails/${emailId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        if (selectedEmailId === emailId) {
          setSelectedEmailId(null);
        }
        await fetchSequence();
      }
    } catch {
      toast.error('Error deleting email step');
    }
  };

  const handleMoveStep = async (emailId: string, direction: 'UP' | 'DOWN', e: React.MouseEvent) => {
    e.stopPropagation();
    if (!sequence) return;

    const emails = [...sequence.emails];
    const index = emails.findIndex((em) => em.id === emailId);
    if (index === -1) return;

    const targetIndex = direction === 'UP' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= emails.length) return;

    // Swap
    const temp = emails[index];
    emails[index] = emails[targetIndex];
    emails[targetIndex] = temp;

    const orderedIds = emails.map((em) => em.id);

    try {
      await fetch(`/api/sequences/${id}/emails`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedEmailIds: orderedIds }),
      });
      await fetchSequence();
    } catch {
      toast.error('Failed to reorder step');
    }
  };

  const handleToggleSequenceStatus = async () => {
    if (!sequence) return;
    const nextStatus = sequence.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    setSequence((prev) => (prev ? { ...prev, status: nextStatus } : prev));

    try {
      await fetch(`/api/sequences/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
    } catch {
      fetchSequence();
    }
  };

  const handleDeleteSequence = async () => {
    const ok = await askConfirm({
      title: 'Delete this entire sequence?',
      description: 'Its emails are deleted and everyone in it stops receiving them. This can’t be undone.',
      confirmLabel: 'Delete sequence',
    });
    if (!ok) return;
    try {
      await fetch(`/api/sequences/${id}`, { method: 'DELETE' });
      router.push('/sequences');
    } catch {
      toast.error('Error deleting sequence');
    }
  };

  const handleProcessQueue = async () => {
    setProcessingQueue(true);
    setQueueMessage(null);
    try {
      const res = await fetch('/api/sequences/process', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setQueueMessage(data.message || 'Queue checked successfully.');
        fetchSequence();
        setTimeout(() => setQueueMessage(null), 4000);
      }
    } catch {
      toast.error('Error processing queue');
    } finally {
      setProcessingQueue(false);
    }
  };

  const [enrollSearch, setEnrollSearch] = useState('');

  const searchContactsToEnroll = async (query: string) => {
    try {
      const params = new URLSearchParams({ status: 'SUBSCRIBED', pageSize: '20', search: query });
      const res = await fetch(`/api/contacts?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setAvailableContacts(data.data);
        if (!data.data.some((c: any) => c.id === selectedContactToEnroll)) {
          setSelectedContactToEnroll(data.data[0]?.id || '');
        }
      }
    } catch {
      console.error('Error searching contacts to enroll');
    }
  };

  const openEnrollModal = async () => {
    setShowEnrollModal(true);
    setEnrollSearch('');
    try {
      const res = await fetch('/api/contacts?status=SUBSCRIBED&pageSize=20');
      const data = await res.json();
      if (data.success) {
        setAvailableContacts(data.data);
        if (data.data.length > 0) {
          setSelectedContactToEnroll(data.data[0].id);
        }
      }
    } catch {
      console.error('Error fetching contacts to enroll');
    }
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContactToEnroll) return;

    setEnrolling(true);
    try {
      const res = await fetch(`/api/sequences/${id}/subscribers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId: selectedContactToEnroll }),
      });
      const data = await res.json();
      if (data.success) {
        setShowEnrollModal(false);
        fetchSequence();
      } else {
        toast.error(data.error || 'Failed to enroll subscriber');
      }
    } catch {
      toast.error('Error enrolling subscriber');
    } finally {
      setEnrolling(false);
    }
  };

  const handleRemoveSubscriber = async (contactId: string) => {
    const ok = await askConfirm({
      title: 'Remove this subscriber from the sequence?',
      description: 'They stop receiving its emails. They stay on your list.',
      confirmLabel: 'Remove',
    });
    if (!ok) return;
    try {
      await fetch(`/api/sequences/${id}/subscribers?contactId=${contactId}`, {
        method: 'DELETE',
      });
      fetchSequence();
    } catch {
      toast.error('Failed to remove subscriber');
    }
  };

  if (loading || !sequence) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-[#8BE600]" />
      </div>
    );
  }

  const selectedStep = sequence.emails.find((e) => e.id === selectedEmailId);

  return (
    <div className="min-h-screen bg-slate-50/70">
      <Header />

      <main className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
        {/* Top Breadcrumb & Sequence Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              href="/sequences"
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Sequences
            </Link>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {sequence.name}
              </h1>
              <button
                onClick={handleToggleSequenceStatus}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  sequence.status === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
                }`}
              >
                {sequence.status === 'ACTIVE' ? (
                  <Play className="w-3 h-3 fill-emerald-600" />
                ) : (
                  <Pause className="w-3 h-3" />
                )}
                <span>{sequence.status === 'ACTIVE' ? 'Active' : 'Paused'}</span>
              </button>
            </div>
            {sequence.description && (
              <p className="text-xs text-slate-500">{sequence.description}</p>
            )}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={handleProcessQueue}
              disabled={processingQueue}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 shadow-xs flex items-center gap-1.5 transition-all disabled:opacity-50"
              title="Process and send all sequence emails currently due"
            >
              <Zap
                className={`w-3.5 h-3.5 ${
                  processingQueue ? 'animate-spin text-amber-500' : 'text-amber-500'
                }`}
              />
              <span>{processingQueue ? 'Processing...' : 'Run Due Queue'}</span>
            </button>

            <button
              onClick={handleDeleteSequence}
              className="px-3.5 py-2 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold rounded-xl border border-slate-200 shadow-xs flex items-center gap-1.5 transition-all"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Sequence
            </button>
          </div>
        </div>

        {queueMessage && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-800 text-xs font-semibold animate-in fade-in duration-150">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{queueMessage}</span>
          </div>
        )}

        {/* Tab Selector */}
        <div className="flex items-center gap-2 border-b border-slate-200/80 pb-3">
          <button
            onClick={() => setActiveTab('emails')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'emails'
                ? 'bg-[#0B0B0B] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
            }`}
          >
            <Mail className="w-4 h-4 text-[#8BE600]" />
            <span>Emails (Drip Chain) • {sequence.emails.length}</span>
          </button>

          <button
            onClick={() => setActiveTab('subscribers')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'subscribers'
                ? 'bg-[#0B0B0B] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
            }`}
          >
            <Users className="w-4 h-4 text-[#8BE600]" />
            <span>Enrolled Subscribers • {sequence.subscribers?.length || 0}</span>
          </button>
        </div>

        {/* EMAILS TAB CONTENT */}
        {activeTab === 'emails' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Chronological Steps List (4 cols) */}
            <div className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Timeline Steps
                </span>
                <button
                  onClick={handleAddStep}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-900 hover:text-black bg-[#8BE600] px-3 py-1.5 rounded-xl transition-all shadow-2xs hover:scale-102"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Email
                </button>
              </div>

              {sequence.emails.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                  <Mail className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="font-semibold text-slate-700">No emails in this sequence</p>
                  <button
                    onClick={handleAddStep}
                    className="mt-3 px-3.5 py-1.5 bg-[#8BE600] text-[#0B0B0B] text-xs font-bold rounded-xl"
                  >
                    + Add Step 1
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {sequence.emails.map((step, idx) => {
                    const isSelected = step.id === selectedEmailId;
                    const delayText =
                      step.delayDays === 0 && step.delayHours === 0
                        ? 'Send Immediately'
                        : `${step.delayDays > 0 ? `${step.delayDays}d ` : ''}${
                            step.delayHours > 0 ? `${step.delayHours}h ` : ''
                          }after previous`;

                    return (
                      <div
                        key={step.id}
                        onClick={() => selectStep(step)}
                        className={`p-4 rounded-2xl border cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-white border-[#8BE600] shadow-md ring-2 ring-[#8BE600]/20'
                            : 'bg-white border-slate-200/80 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
                          <span className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span className="w-5 h-5 rounded-full bg-slate-900 text-[#8BE600] text-[10px] flex items-center justify-center font-bold">
                              {idx + 1}
                            </span>
                            <span>Step {idx + 1}</span>
                          </span>

                          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {delayText}
                          </span>
                        </div>

                        <p className="font-bold text-xs text-slate-900 truncate">
                          {step.subject}
                        </p>
                        {step.previewText && (
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {step.previewText}
                          </p>
                        )}

                        <div className="flex items-center justify-between pt-2.5 mt-2.5 border-t border-slate-100 text-[11px]">
                          <span className="text-slate-400">
                            {step.sentCount} sent • {step.openedCount} opened
                          </span>

                          <div className="flex items-center gap-1">
                            {idx > 0 && (
                              <button
                                onClick={(e) => handleMoveStep(step.id, 'UP', e)}
                                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded"
                                title="Move up"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                            )}
                            {idx < sequence.emails.length - 1 && (
                              <button
                                onClick={(e) => handleMoveStep(step.id, 'DOWN', e)}
                                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded"
                                title="Move down"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              onClick={(e) => handleDeleteStep(step.id, e)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded ml-1"
                              title="Delete step"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Column: Step Editor (8 cols) */}
            <div className="lg:col-span-8">
              {selectedStep ? (
                <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs space-y-5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="font-extrabold text-base text-slate-900">
                        Edit Step #{sequence.emails.findIndex((e) => e.id === selectedEmailId) + 1}
                      </h3>
                      <p className="text-xs text-slate-500">Subject line, timing delay, and content</p>
                    </div>

                    <div className="flex items-center gap-2">
                      {saveSuccess && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 animate-in fade-in">
                          <CheckCircle2 className="w-4 h-4" /> Saved!
                        </span>
                      )}
                      <button
                        onClick={handleSaveStep}
                        disabled={savingEmail}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-sm transition-all disabled:opacity-50"
                      >
                        {savingEmail ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Save Step</span>
                      </button>
                    </div>
                  </div>

                  {/* Delay Settings Row */}
                  <div className="p-4 rounded-2xl bg-[#F7F7F2] border border-[#E5E5DF] flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-slate-600" />
                      <span className="text-xs font-bold text-slate-900">Send Timing Delay:</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          value={editDelayDays}
                          onChange={(e) => setEditDelayDays(Math.max(0, parseInt(e.target.value, 10) || 0))}
                          className="w-16 px-2.5 py-1 text-xs font-bold rounded-xl border border-slate-300 bg-white text-center"
                        />
                        <span className="text-xs text-slate-600 font-semibold">Days</span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          max="23"
                          value={editDelayHours}
                          onChange={(e) => setEditDelayHours(Math.max(0, parseInt(e.target.value, 10) || 0))}
                          className="w-16 px-2.5 py-1 text-xs font-bold rounded-xl border border-slate-300 bg-white text-center"
                        />
                        <span className="text-xs text-slate-600 font-semibold">Hours</span>
                      </div>

                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as any)}
                        className="px-3 py-1 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-slate-700"
                      >
                        <option value="ACTIVE">Status: Active</option>
                        <option value="DRAFT">Status: Draft (Skip)</option>
                      </select>
                    </div>
                  </div>

                  {/* Subject Line & Preview Text */}
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Email Subject Line
                      </label>
                      <input
                        type="text"
                        value={editSubject}
                        onChange={(e) => setEditSubject(e.target.value)}
                        placeholder="e.g. Day 1: Welcome to the masterclass"
                        className="w-full px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#8BE600]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                        Preview Text (Snippet)
                      </label>
                      <input
                        type="text"
                        value={editPreviewText}
                        onChange={(e) => setEditPreviewText(e.target.value)}
                        placeholder="Shown in the inbox preview below the subject line"
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#8BE600]"
                      />
                    </div>
                  </div>



                  {/* Body Editor with Normal Text, HTML Code & Preview Mode */}
                  <EmailDraftEditor draft={draft} rows={15} accentClass="text-[#0B0B0B]" />
                </div>
              ) : (
                <div className="bg-white rounded-3xl border border-slate-200/80 p-16 text-center text-slate-400">
                  <Mail className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                  <p className="text-sm font-semibold text-slate-700">No step selected</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Select a step from the timeline or click &quot;+ Add Email&quot; to begin.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUBSCRIBERS TAB CONTENT */}
        {activeTab === 'subscribers' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Enrolled Subscribers</h3>
                <p className="text-xs text-slate-500">
                  Subscribers currently progressing through or completed this drip sequence
                </p>
              </div>

              <button
                onClick={openEnrollModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-sm transition-all"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ Enroll Subscriber</span>
              </button>
            </div>

            {sequence.subscribers.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-16 text-center text-slate-400">
                <Users className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-semibold text-slate-700">No subscribers enrolled yet</p>
                <p className="text-xs text-slate-400 mt-1">
                  Enroll subscribers manually or configure an Event Rule to automatically subscribe them on form submit or tag add.
                </p>
                <button
                  onClick={openEnrollModal}
                  className="mt-4 px-4 py-2 text-xs font-bold rounded-xl bg-[#0B0B0B] text-white hover:bg-slate-800"
                >
                  Enroll First Subscriber
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 uppercase tracking-wider font-semibold">
                      <th className="py-3 px-4">Subscriber</th>
                      <th className="py-3 px-4">Rating</th>
                      <th className="py-3 px-4">Current Progress</th>
                      <th className="py-3 px-4">Next Send Scheduled</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sequence.subscribers.map((sub) => {
                      const totalSteps = sequence.emails.length;
                      const stepDisplay =
                        sub.status === 'COMPLETED'
                          ? `Completed (${totalSteps}/${totalSteps})`
                          : `Step ${sub.currentStep + 1} of ${totalSteps}`;

                      return (
                        <tr key={sub.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-4">
                            <div>
                              <p className="font-bold text-slate-900">
                                {sub.contact.firstName || sub.contact.lastName
                                  ? `${sub.contact.firstName || ''} ${sub.contact.lastName || ''}`.trim()
                                  : sub.contact.email}
                              </p>
                              <p className="text-[11px] text-slate-400">{sub.contact.email}</p>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <StarRating score={sub.contact.engagementScore ?? 3} size="sm" />
                          </td>

                          <td className="py-3 px-4 font-semibold text-slate-700">
                            {stepDisplay}
                          </td>

                          <td className="py-3 px-4 text-slate-500 text-[11px]">
                            {sub.status === 'COMPLETED'
                              ? 'Finished'
                              : sub.nextSendAt
                              ? formatDate(sub.nextSendAt)
                              : 'Pending'}
                          </td>

                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                sub.status === 'ACTIVE'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : sub.status === 'COMPLETED'
                                  ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  sub.status === 'ACTIVE'
                                    ? 'bg-emerald-500'
                                    : sub.status === 'COMPLETED'
                                    ? 'bg-purple-500'
                                    : 'bg-slate-400'
                                }`}
                              />
                              {sub.status}
                            </span>
                          </td>

                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => handleRemoveSubscriber(sub.contactId)}
                              className="text-xs text-slate-400 hover:text-rose-600 font-semibold"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Enroll Subscriber Modal */}
      <Modal
        open={showEnrollModal}
        onClose={() => setShowEnrollModal(false)}
        title="Enroll subscriber"
        icon={<UserPlus />}
        size="md"
        dismissible={!enrolling}
      >
        <form onSubmit={handleEnrollSubmit} className="modal-form">
          <ModalBody className="space-y-4">
            <div>
              <label htmlFor="enroll-contact" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Select Subscriber to Enroll
              </label>
              <input
                type="search"
                aria-label="Search subscribers"
                value={enrollSearch}
                onChange={(e) => {
                  setEnrollSearch(e.target.value);
                  searchContactsToEnroll(e.target.value);
                }}
                placeholder="Search by email or name"
                className="w-full mb-2 px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
              />
              <select
                id="enroll-contact"
                required
                value={selectedContactToEnroll}
                onChange={(e) => setSelectedContactToEnroll(e.target.value)}
                aria-describedby="enroll-contact-hint"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
              >
                <option value="">Select subscriber...</option>
                {availableContacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.email} {c.firstName ? `(${c.firstName})` : ''}
                  </option>
                ))}
              </select>
              <p id="enroll-contact-hint" className="text-[11px] text-slate-400 mt-1">
                They will immediately begin at Step 1 according to the step timing delays.
              </p>
            </div>
          </ModalBody>

          <ModalFooter>
            <button
              type="button"
              onClick={() => setShowEnrollModal(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={enrolling || !selectedContactToEnroll}
              className="px-5 py-2 text-xs font-bold rounded-xl bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] disabled:opacity-50 flex items-center gap-1.5"
            >
              {enrolling && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>Enroll in Sequence</span>
            </button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}
