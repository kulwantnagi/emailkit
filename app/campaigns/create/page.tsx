'use client';

import React, { useState, useEffect } from 'react';
import { askConfirm, toast } from '@/lib/ui/feedback';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/Header';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import {
  Send,
  Save,
  Eye,
  Smartphone,
  Monitor,
  Users,
  Tag,
  Layers,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FileCode,
  ArrowLeft,
  X,
  Type,
  Search,
  Check,
  Plus,
  Hash,
} from 'lucide-react';
import { EmailDraftEditor } from '@/components/editor/EmailDraftEditor';
import { useEmailDraft } from '@/components/editor/useEmailDraft';
import { previewHtml } from '@/lib/email/render';
import { useBrandHeaderLogo } from '@/components/editor/useBrandHeaderLogo';
import { APP_NAME } from '@/lib/config/app';
import { PresendChecklist } from '@/components/campaigns/PresendChecklist';
import { composerChecks, hasBlock, type PresendCheck } from '@/lib/deliverability/presend';

const DEFAULT_NORMAL_TEXT = `Hi {{firstName}},

Thank you for being part of ${APP_NAME}! We are excited to share our latest updates, insights, and strategies with you.

Here is what's new this week:
• Practical tactics you can implement right away
• Important updates to improve your workflow
• Key lessons to achieve consistent growth

Have any questions or thoughts? Reply directly to this email and let us know!

Best regards,
The ${APP_NAME} Team`;

export default function CreateCampaignPage() {
  const headerLogo = useBrandHeaderLogo();
  const router = useRouter();

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [senderName, setSenderName] = useState(process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit');
  const [senderEmail, setSenderEmail] = useState(`mail@${(() => { try { return new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://emailkit.online').hostname; } catch { return 'emailkit.online'; } })()}`);
  const [audienceType, setAudienceType] = useState<'ALL' | 'TAGS' | 'SEGMENT'>('ALL');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedSegmentId, setSelectedSegmentId] = useState('');
  const draft = useEmailDraft({ text: DEFAULT_NORMAL_TEXT });

  const [availableTags, setAvailableTags] = useState<{ id: string; name: string; color?: string; _count?: { contacts: number } }[]>([]);
  const [tagSearch, setTagSearch] = useState('');
  const [isSearchingTags, setIsSearchingTags] = useState(false);
  const [isCreatingTag, setIsCreatingTag] = useState(false);
  const [availableSegments, setAvailableSegments] = useState<{ id: string; name: string }[]>([]);
  const [recipientCount, setRecipientCount] = useState<number>(0);
  const [isCalculatingCount, setIsCalculatingCount] = useState(false);

  // Modals & States
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [showTestModal, setShowTestModal] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [isSending, setIsSending] = useState(false);
  // Empty means "send now"; otherwise a local date and time from the picker
  const [scheduleAt, setScheduleAt] = useState('');
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [checks, setChecks] = useState<PresendCheck[]>([]);
  const [subjectTouched, setSubjectTouched] = useState(false);
  // Holds the send button while the checks run, so a second click cannot start a second send.
  const [isChecking, setIsChecking] = useState(false);

  // Fetch Tags and Segments
  useEffect(() => {
    async function loadData() {
      try {
        const [tagsRes, segsRes, settingsRes] = await Promise.all([
          fetch('/api/tags'),
          fetch('/api/segments'),
          fetch('/api/settings/email'),
        ]);

        if (tagsRes.ok) {
          const t = await tagsRes.json();
          if (t.data) setAvailableTags(t.data);
        }
        if (segsRes.ok) {
          const s = await segsRes.json();
          if (s.data) setAvailableSegments(s.data);
        }
        if (settingsRes.ok) {
          const st = await settingsRes.json();
          if (st.data) {
            if (st.data.fromName) setSenderName(st.data.fromName);
            if (st.data.fromEmail) setSenderEmail(st.data.fromEmail);
          }
        }

        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const templateId = params.get('template');
          if (templateId) {
            const tmplRes = await fetch(`/api/templates/${templateId}`).catch(() => null);
            if (tmplRes && tmplRes.ok) {
              const tmplData = await tmplRes.json();
              if (tmplData?.data) {
                if (tmplData.data.name) setTitle(tmplData.data.name);
                if (tmplData.data.subject) setSubject(tmplData.data.subject);
                if (tmplData.data.htmlContent) draft.setHtml(tmplData.data.htmlContent);
              }
            }
          }
        }
      } catch (err) {
        console.error('Error loading campaign defaults:', err);
      }
    }
    loadData();
  }, []);

  // Search tags directly from database when user types
  useEffect(() => {
    if (!tagSearch.trim()) return;
    const timer = setTimeout(async () => {
      setIsSearchingTags(true);
      try {
        const res = await fetch(`/api/tags?search=${encodeURIComponent(tagSearch.trim())}`);
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
          setAvailableTags((prev) => {
            const map = new Map(prev.map((t) => [t.id, t]));
            data.data.forEach((t: { id: string; name: string; color?: string; _count?: { contacts: number } }) => map.set(t.id, t));
            return Array.from(map.values());
          });
        }
      } catch (err) {
        console.error('Error searching tags from database:', err);
      } finally {
        setIsSearchingTags(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [tagSearch]);

  const handleQuickCreateTag = async () => {
    if (!tagSearch.trim()) return;
    setIsCreatingTag(true);
    try {
      const res = await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: tagSearch.trim(), color: '#2E9E5B' }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        const newTag = data.data;
        setAvailableTags((prev) => [newTag, ...prev]);
        setSelectedTags((prev) => [...prev, newTag.name]);
        setTagSearch('');
      }
    } catch (err) {
      console.error('Failed to create tag:', err);
    } finally {
      setIsCreatingTag(false);
    }
  };

  // Update recipient preview count
  useEffect(() => {
    async function updateCount() {
      setIsCalculatingCount(true);
      try {
        const res = await fetch('/api/segments/preview-count', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audienceType,
            targetTags: selectedTags,
            segmentId: audienceType === 'SEGMENT' ? selectedSegmentId : undefined,
          }),
        });

        if (res.ok) {
          const data = await res.json();
          setRecipientCount(data.recipientCount ?? 0);
        }
      } catch (err) {
        console.error('Failed to calculate recipients:', err);
      } finally {
        setIsCalculatingCount(false);
      }
    }

    updateCount();
  }, [audienceType, selectedTags, selectedSegmentId]);

  // Null when the checks could not run; the send route runs them again either way.
  const fetchChecks = async (signal?: AbortSignal): Promise<PresendCheck[] | null> => {
    try {
      const res = await fetch('/api/campaigns/checks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, previewText, html: draft.html, fromEmail: senderEmail }),
        signal,
      });
      const data = await res.json();
      return res.ok && data.success ? data.checks : null;
    } catch {
      return null;
    }
  };

  // Keep the checklist in step with the draft.
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const next = await fetchChecks(controller.signal);
      if (!controller.signal.aborted) setChecks(next ?? []);
    }, 800);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [subject, previewText, draft.html, senderEmail]);

  const shownChecks = composerChecks(checks, subjectTouched || subject.trim() !== '');

  const handleSendTest = async () => {
    if (!testEmail || !testEmail.includes('@')) {
      toast.warning('Please enter a valid email address');
      return;
    }
    setIsSendingTest(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/settings/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toEmail: testEmail }),
      });
      const data = await res.json();
      if (data.success) {
        setTestResult({ success: true, message: data.message });
      } else {
        setTestResult({ success: false, message: data.error || 'Failed to send test email' });
      }
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Error sending test' });
    } finally {
      setIsSendingTest(false);
    }
  };

  const handleSendBroadcast = async () => {
    const effectiveHtml = draft.html;

    if (!subject.trim()) {
      toast.warning('Please provide an email subject line.');
      return;
    }
    if (!effectiveHtml.trim()) {
      toast.warning('Please enter your email content.');
      return;
    }
    if (recipientCount === 0) {
      toast.warning('No recipients matched your audience criteria.');
      return;
    }

    const scheduledDate = scheduleAt ? new Date(scheduleAt) : null;
    if (scheduledDate && (Number.isNaN(scheduledDate.getTime()) || scheduledDate.getTime() <= Date.now())) {
      toast.warning('Choose a send time in the future, or clear it to send now.');
      return;
    }

    setIsChecking(true);
    const latest = await fetchChecks();
    setIsChecking(false);
    if (latest) {
      setChecks(latest);
      if (hasBlock(latest)) {
        toast.warning('Fix the blocking checks before sending.');
        return;
      }
    }

    const ok = await askConfirm(
      scheduledDate
        ? {
            title: `Schedule for ${scheduledDate.toLocaleString()}?`,
            description: `It goes to everyone who matches the audience at that time (${recipientCount.toLocaleString()} right now).`,
            confirmLabel: 'Schedule campaign',
            tone: 'default',
          }
        : {
            title: `Send to ${recipientCount.toLocaleString()} subscriber${recipientCount === 1 ? '' : 's'} now?`,
            description: 'Sending starts right away. You can stop it from the campaign page while it’s still going.',
            confirmLabel: 'Send now',
            tone: 'default',
          }
    );
    if (!ok) {
      return;
    }

    setIsSending(true);
    setErrorMessage('');

    try {
      const res = await fetch('/api/campaigns/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title || subject,
          subject,
          previewText,
          senderName,
          senderEmail,
          audienceType,
          targetTags: selectedTags,
          segmentId: selectedSegmentId || null,
          htmlContent: effectiveHtml,
          scheduledAt: scheduledDate ? scheduledDate.toISOString() : null,
        }),
      });

      const data = await res.json();
      if (Array.isArray(data.checks)) setChecks(data.checks);
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to send broadcast');
      }

      router.push(`/campaigns/${data.broadcastId}`);
    } catch (err: any) {
      setErrorMessage(err.message || 'Error occurred while broadcasting.');
      setIsSending(false);
    }
  };

  const handleSaveDraft = async () => {
    const effectiveHtml = draft.html;

    if (!subject.trim()) {
      toast.warning('Please specify a subject before saving draft.');
      return;
    }
    setIsSavingDraft(true);
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title || subject,
          subject,
          previewText,
          senderName,
          senderEmail,
          audienceType,
          targetTags: selectedTags,
          segmentId: selectedSegmentId || null,
          htmlContent: effectiveHtml,
        }),
      });
      const data = await res.json();
      if (data.success) {
        router.push('/campaigns');
      }
    } catch (err) {
      toast.error('Error saving draft');
    } finally {
      setIsSavingDraft(false);
    }
  };

  return (
    <>
      <Header title="New Email Campaign" subtitle="Compose and broadcast your newsletter" />

      <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Campaigns</span>
          </Link>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setShowPreviewModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-xl  transition-all"
            >
              <Eye className="w-3.5 h-3.5 text-stone-500" />
              <span>Preview</span>
            </button>
            <button
              onClick={() => setShowTestModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-all"
            >
              <Send className="w-3.5 h-3.5 text-indigo-600" />
              <span>Send Test</span>
            </button>
            <button
              onClick={handleSaveDraft}
              disabled={isSavingDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-white hover:bg-stone-50 border border-stone-200 rounded-xl  transition-all"
            >
              <Save className="w-3.5 h-3.5 text-stone-500" />
              <span>{isSavingDraft ? 'Saving...' : 'Save Draft'}</span>
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-stone-700 bg-white border border-stone-200 rounded-xl ">
              <span className="text-stone-500">Send at</span>
              <input
                type="datetime-local"
                value={scheduleAt}
                onChange={(e) => setScheduleAt(e.target.value)}
                aria-label="Scheduled send time (leave empty to send now)"
                className="bg-transparent text-xs text-stone-800 focus:outline-none"
              />
              {scheduleAt && (
                <button
                  type="button"
                  onClick={() => setScheduleAt('')}
                  className="text-stone-400 hover:text-stone-700"
                  aria-label="Clear scheduled time"
                >
                  ×
                </button>
              )}
            </label>
            <button
              onClick={handleSendBroadcast}
              disabled={isSending || isChecking || recipientCount === 0 || hasBlock(shownChecks)}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-[#1A1A1A] hover:bg-black disabled:opacity-50 disabled:cursor-not-allowed rounded-xl  transition-all "
            >
              {isSending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{scheduleAt ? 'Scheduling...' : 'Broadcasting...'}</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>{scheduleAt ? 'Schedule Broadcast' : 'Send Broadcast'} ({recipientCount})</span>
                </>
              )}
            </button>
          </div>
        </div>

        {errorMessage && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <PresendChecklist checks={shownChecks} />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Column: Subject & Editor */}
          <div className="lg:col-span-2 space-y-6">
            {/* Subject and Title */}
            <div className="bg-white p-6 rounded-2xl border border-stone-200/80  space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">Campaign Name (Internal)</label>
                <input
                  type="text"
                  placeholder="e.g. October Feature Announcement"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-stone-700">Subject Line</label>
                  <span className="text-[11px] text-stone-400">Supports merge fields</span>
                </div>
                <input
                  type="text"
                  placeholder="e.g. Special update for {{firstName}}! 🌟"
                  value={subject}
                  onChange={(e) => {
                    setSubjectTouched(true);
                    setSubject(e.target.value);
                  }}
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">Preview Text (Inbox Snippet)</label>
                <input
                  type="text"
                  placeholder="Brief preview visible in inbox preview before opening..."
                  value={previewText}
                  onChange={(e) => setPreviewText(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Email Content Editor */}
            <div className="bg-white p-6 rounded-2xl border border-stone-200/80 ">
              <EmailDraftEditor draft={draft} rows={16} showPreview={false} />
            </div>
          </div>

          {/* Sidebar: Audience & Sender */}
          <div className="space-y-6">
            {/* Audience Card */}
            <div className="bg-white p-6 rounded-2xl border border-stone-200/80  space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-stone-800 flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  Audience Targeting
                </h3>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {isCalculatingCount ? (
                    <Loader2 className="w-3 h-3 animate-spin text-indigo-600" />
                  ) : (
                    `${recipientCount} Contacts`
                  )}
                </span>
              </div>

              <div className="space-y-2">
                <label
                  onClick={() => setAudienceType('ALL')}
                  className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                    audienceType === 'ALL'
                      ? 'border-indigo-600 bg-indigo-50/40 text-indigo-900'
                      : 'border-stone-200 hover:bg-stone-50 text-stone-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="audience"
                      checked={audienceType === 'ALL'}
                      onChange={() => setAudienceType('ALL')}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-xs font-semibold">All Subscribers</span>
                  </div>
                </label>

                <label
                  onClick={() => setAudienceType('TAGS')}
                  className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                    audienceType === 'TAGS'
                      ? 'border-indigo-600 bg-indigo-50/40 text-indigo-900'
                      : 'border-stone-200 hover:bg-stone-50 text-stone-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="audience"
                      checked={audienceType === 'TAGS'}
                      onChange={() => setAudienceType('TAGS')}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-xs font-semibold">Specific Tags</span>
                  </div>
                </label>

                <label
                  onClick={() => setAudienceType('SEGMENT')}
                  className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                    audienceType === 'SEGMENT'
                      ? 'border-indigo-600 bg-indigo-50/40 text-indigo-900'
                      : 'border-stone-200 hover:bg-stone-50 text-stone-700'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="audience"
                      checked={audienceType === 'SEGMENT'}
                      onChange={() => setAudienceType('SEGMENT')}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-xs font-semibold">Saved Segment</span>
                  </div>
                </label>
              </div>

              {/* Searchable Tag Picker from Database */}
              {audienceType === 'TAGS' && (
                <div className="p-4 bg-stone-50/90 rounded-2xl border border-stone-200/90 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-semibold text-stone-700  block">
                        Search &amp; Select Tags
                      </span>
                      <p className="text-[11px] text-stone-400 mt-0.5">
                        Target subscribers attached to any of the selected database tags
                      </p>
                    </div>
                    {selectedTags.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedTags([])}
                        className="text-[11px] font-medium text-rose-600 hover:text-rose-700 transition-colors cursor-pointer"
                      >
                        Clear All ({selectedTags.length})
                      </button>
                    )}
                  </div>

                  {/* Selected Tags Dismissible Chips */}
                  {selectedTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 p-2 bg-white rounded-xl border border-stone-200/80 ">
                      {selectedTags.map((tagName) => {
                        const tagObj = availableTags.find((t) => t.name === tagName);
                        const tagColor = tagObj?.color || '#6366f1';
                        return (
                          <span
                            key={tagName}
                            className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-900 border border-indigo-200/80  group"
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: tagColor }}
                            />
                            <span>#{tagName}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedTags((prev) => prev.filter((t) => t !== tagName))
                              }
                              className="p-0.5 text-indigo-400 hover:text-indigo-900 hover:bg-indigo-100 rounded-md transition-colors cursor-pointer"
                              title={`Remove #${tagName}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Database Search Input */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={tagSearch}
                      onChange={(e) => setTagSearch(e.target.value)}
                      placeholder="Search tags from database (e.g. newsletter, vip, customer)..."
                      className="w-full pl-9 pr-9 py-2 text-xs font-semibold bg-white border border-stone-200 rounded-xl text-stone-900 placeholder:text-stone-400 focus:outline-hidden focus:ring-2 focus:ring-[#1A1A1A]/15 transition-all "
                    />
                    {isSearchingTags ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#2E9E5B] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
                    ) : tagSearch ? (
                      <button
                        type="button"
                        onClick={() => setTagSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    ) : null}
                  </div>

                  {/* Matching Tags Results Grid */}
                  {(() => {
                    const filtered = availableTags.filter((t) =>
                      !tagSearch.trim() || t.name.toLowerCase().includes(tagSearch.trim().toLowerCase())
                    );

                    return (
                      <div className="max-h-52 overflow-y-auto space-y-1 rounded-xl bg-white border border-stone-200/80 p-2 divide-y divide-stone-100">
                        {filtered.length === 0 ? (
                          <div className="py-6 text-center text-xs text-stone-500">
                            {tagSearch ? (
                              <div className="space-y-2">
                                <p className="text-stone-600">No tag found matching &quot;{tagSearch}&quot;</p>
                                <button
                                  type="button"
                                  onClick={handleQuickCreateTag}
                                  disabled={isCreatingTag}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A1A1A] text-white hover:bg-black transition-colors  disabled:opacity-50 cursor-pointer"
                                >
                                  {isCreatingTag ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Plus className="w-3 h-3" />
                                  )}
                                  <span>Create &amp; Select &quot;#{tagSearch.trim()}&quot;</span>
                                </button>
                              </div>
                            ) : (
                              <p>No tags in database. Create tags on the Tags page.</p>
                            )}
                          </div>
                        ) : (
                          filtered.map((t) => {
                            const isSelected = selectedTags.includes(t.name);
                            const contactCount = t._count?.contacts ?? 0;
                            const tagColor = t.color || '#6366f1';

                            return (
                              <div
                                key={t.id}
                                onClick={() => {
                                  setSelectedTags((prev) =>
                                    isSelected ? prev.filter((x) => x !== t.name) : [...prev, t.name]
                                  );
                                }}
                                className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${
                                  isSelected
                                    ? 'bg-indigo-50/70 text-indigo-950 font-medium'
                                    : 'hover:bg-stone-50 text-stone-700'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`w-4 h-4 rounded-md flex items-center justify-center border transition-all ${
                                      isSelected
                                        ? 'bg-indigo-600 border-indigo-600 text-white'
                                        : 'border-stone-300 bg-white'
                                    }`}
                                  >
                                    {isSelected && <Check className="w-3 h-3" />}
                                  </span>

                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: tagColor }}
                                  />

                                  <span className="text-xs truncate">#{t.name}</span>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[11px] font-semibold text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">
                                    {contactCount} {contactCount === 1 ? 'contact' : 'contacts'}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex items-center justify-between pt-1 text-[11px] text-stone-400">
                    <span>Targeting tags: {selectedTags.length} active</span>
                    <Link
                      href="/tags"
                      target="_blank"
                      className="font-medium text-stone-600 hover:text-stone-900 underline flex items-center gap-1"
                    >
                      Manage Tags Page
                    </Link>
                  </div>
                </div>
              )}

              {/* Segment Picker */}
              {audienceType === 'SEGMENT' && (
                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
                  <span className="text-[11px] font-medium text-stone-500  block">Choose Segment</span>
                  {availableSegments.length === 0 ? (
                    <p className="text-xs text-stone-400">No saved segments. Create one in Segments tab.</p>
                  ) : (
                    <select
                      value={selectedSegmentId}
                      onChange={(e) => setSelectedSegmentId(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    >
                      <option value="">Select a segment...</option>
                      {availableSegments.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            {/* Sender Identity Card */}
            <div className="bg-white p-6 rounded-2xl border border-stone-200/80  space-y-4">
              <h3 className="text-sm font-medium text-stone-800">Sender Identity</h3>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">From Name</label>
                <input
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">From Email Address</label>
                <input
                  type="email"
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      <Modal
        open={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        title="Email live preview"
        icon={<Eye />}
        size="2xl"
        headerExtra={
          <div className="flex items-center bg-white p-1 rounded-lg border border-stone-200" role="group" aria-label="Preview device">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              aria-pressed={previewDevice === 'desktop'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1 transition-colors ${
                previewDevice === 'desktop' ? 'bg-indigo-600 text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Monitor className="w-3 h-3" aria-hidden="true" />
              Desktop
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              aria-pressed={previewDevice === 'mobile'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1 transition-colors ${
                previewDevice === 'mobile' ? 'bg-indigo-600 text-white' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Smartphone className="w-3 h-3" aria-hidden="true" />
              Mobile
            </button>
          </div>
        }
      >
        <ModalBody className="bg-stone-100 flex justify-center">
          <div
            className={`bg-white rounded-xl shadow-lg border border-stone-200 overflow-hidden transition-all duration-200 ${
              previewDevice === 'mobile' ? 'w-[375px]' : 'w-full max-w-2xl'
            }`}
          >
            {/* Mock Browser/Client Header */}
            <div className="p-3 bg-stone-50 border-b border-stone-200 text-xs text-stone-600">
              <p>
                <strong>From:</strong> {senderName} &lt;{senderEmail}&gt;
              </p>
              <p>
                <strong>Subject:</strong> {subject || '(No Subject)'}
              </p>
            </div>
            <iframe
              title="Email Preview"
              srcDoc={previewHtml(draft.html, { headerLogo })}
              className="w-full min-h-[500px] border-none"
            />
          </div>
        </ModalBody>
      </Modal>

      {/* Test Email Modal */}
      <Modal
        open={showTestModal}
        onClose={() => setShowTestModal(false)}
        title="Send test email"
        description="Deliver a live test message to verify how your subject line and formatting render in actual email clients."
        icon={<Send />}
        size="md"
        dismissible={!isSendingTest}
      >
        <ModalBody className="space-y-4">
          <div>
            <label htmlFor="test-email" className="block text-xs font-medium text-stone-700 mb-1">Destination Email</label>
            <input
              id="test-email"
              type="email"
              placeholder="you@example.com"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              className="w-full px-3.5 py-2 text-xs bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {testResult && (
            <div
              role={testResult.success ? 'status' : 'alert'}
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                testResult.success
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" aria-hidden="true" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}
        </ModalBody>

        <ModalFooter>
          <button
            type="button"
            onClick={() => setShowTestModal(false)}
            className="px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 rounded-xl transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSendTest}
            disabled={isSendingTest}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-xl shadow-md shadow-indigo-600/20 transition-all"
          >
            {isSendingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Send className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>Send Test Now</span>
          </button>
        </ModalFooter>
      </Modal>
    </>
  );
}
