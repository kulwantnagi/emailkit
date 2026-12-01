'use client';

import React, { useState, useEffect } from 'react';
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
  ArrowRight,
  Mail,
  Users,
  Clock,
  Trash2,
  CheckCircle2,
  Loader2,
  Zap,
  TrendingUp,
  LayoutGrid,
  List,
} from 'lucide-react';

interface SequenceItem {
  id: string;
  name: string;
  description?: string | null;
  status: 'ACTIVE' | 'PAUSED';
  createdAt: string;
  emails: any[];
  activeSubscribers: number;
  totalSent: number;
  totalOpened: number;
  openRate: string;
  _count?: { subscribers: number; emails: number };
}

export default function SequencesPage() {
  const router = useRouter();
  const [sequences, setSequences] = useState<SequenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  // Runner state
  const [processingQueue, setProcessingQueue] = useState(false);
  const [processResult, setProcessResult] = useState<string | null>(null);

  useEffect(() => {
    fetchSequences();
  }, []);

  const fetchSequences = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/sequences');
      const data = await res.json();
      if (data.success) {
        setSequences(data.data);
      }
    } catch (err) {
      console.error('Failed to load sequences:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSequence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;

    setCreating(true);
    try {
      const res = await fetch('/api/sequences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          description: newDesc.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (data.success && data.data?.id) {
        router.push(`/sequences/${data.data.id}`);
      } else {
        toast.error(data.error || 'Failed to create sequence');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error creating sequence');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleStatus = async (seq: SequenceItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextStatus = seq.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    setSequences((prev) =>
      prev.map((s) => (s.id === seq.id ? { ...s, status: nextStatus } : s))
    );

    try {
      await fetch(`/api/sequences/${seq.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
    } catch {
      fetchSequences();
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await askConfirm({
      title: 'Delete this sequence?',
      description: 'Its emails are deleted and everyone in it stops receiving them. This can’t be undone.',
      confirmLabel: 'Delete sequence',
    });
    if (!ok) return;

    setSequences((prev) => prev.filter((s) => s.id !== id));
    try {
      await fetch(`/api/sequences/${id}`, { method: 'DELETE' });
    } catch {
      fetchSequences();
    }
  };

  const handleProcessQueue = async () => {
    setProcessingQueue(true);
    setProcessResult(null);
    try {
      const res = await fetch('/api/sequences/process', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setProcessResult(data.message || 'Queue processed successfully.');
        fetchSequences();
        setTimeout(() => setProcessResult(null), 4000);
      } else {
        toast.error(data.error || 'Failed to process sequence queue');
      }
    } catch {
      toast.error('Error triggering sequence queue');
    } finally {
      setProcessingQueue(false);
    }
  };

  const activeSequencesCount = sequences.filter((s) => s.status === 'ACTIVE').length;
  const totalSubscribersEnrolled = sequences.reduce(
    (acc, s) => acc + (s.activeSubscribers || 0),
    0
  );
  const totalEmailsSent = sequences.reduce((acc, s) => acc + (s.totalSent || 0), 0);

  return (
    <>
      <Header
        title="Email Sequences"
        subtitle="Chronological multi-step drip funnels, welcome series, and nurture sequences"
      />

      <main className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
        {/* Top Header & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
              <ListOrdered className="w-7 h-7 text-[#8BE600]" />
              Drip Sequences
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Automated onboarding and sales emails scheduled across days or hours
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* View Mode Toggle */}
            <div className="inline-flex items-center bg-white rounded-xl border border-slate-200 p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === 'list'
                    ? 'bg-[#0B0B0B] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
                title="Full-Width Cards"
              >
                <List className="w-3.5 h-3.5" />
                <span>Full-Width</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === 'grid'
                    ? 'bg-[#0B0B0B] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
                title="Grid Cards"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Grid</span>
              </button>
            </div>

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
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2 bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              + Create Sequence
            </button>
          </div>
        </div>

        {processResult && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-800 text-xs font-semibold animate-in fade-in duration-150">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{processResult}</span>
          </div>
        )}

        {/* 4 Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Sequences
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{sequences.length}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 flex items-center gap-1">
              <Play className="w-3.5 h-3.5" /> Active Drips
            </p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{activeSequencesCount}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 flex items-center gap-1">
              <Users className="w-3.5 h-3.5" /> Active Subscribers
            </p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{totalSubscribersEnrolled}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-600 flex items-center gap-1">
              <Mail className="w-3.5 h-3.5" /> Drip Emails Sent
            </p>
            <p className="text-2xl font-bold text-purple-700 mt-1">{totalEmailsSent}</p>
          </div>
        </div>

        {/* Sequences List / Grid */}
        {loading ? (
          <div className="p-16 flex items-center justify-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-[#8BE600]" />
          </div>
        ) : sequences.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-16 text-center shadow-xs">
            <ListOrdered className="w-12 h-12 text-[#8BE600] mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800">No email sequences created</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Build a multi-email drip series to welcome new subscribers, pitch your products, or educate your audience on autopilot.
            </p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#0B0B0B] text-white hover:bg-slate-800 shadow-sm transition-all"
            >
              <Plus className="w-4 h-4 text-[#8BE600]" />
              Build First Sequence
            </button>
          </div>
        ) : viewMode === 'list' ? (
          /* Full-Width Sequence Cards (List Mode) */
          <div className="space-y-4">
            {sequences.map((seq) => {
              const isActive = seq.status === 'ACTIVE';
              const emailCount = seq._count?.emails || seq.emails?.length || 0;

              return (
                <div
                  key={seq.id}
                  onClick={() => router.push(`/sequences/${seq.id}`)}
                  className="w-full bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs hover:shadow-md hover:border-[#8BE600] cursor-pointer transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-5 group"
                >
                  {/* Left: Icon, Step Badge, Title, Description */}
                  <div className="flex items-start gap-4 flex-1 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-[#F7F7F2] border border-[#E5E5DF] flex items-center justify-center shrink-0 group-hover:bg-[#8BE600]/15 group-hover:border-[#8BE600]/40 transition-colors">
                      <ListOrdered className="w-6 h-6 text-[#111111]" />
                    </div>

                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 uppercase tracking-wider">
                          {emailCount} {emailCount === 1 ? 'Step' : 'Steps'}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Created {formatDate(seq.createdAt)}
                        </span>
                      </div>

                      <h3 className="font-extrabold text-base sm:text-lg text-slate-900 group-hover:text-black group-hover:underline transition-colors truncate">
                        {seq.name}
                      </h3>

                      {seq.description && (
                        <p className="text-xs text-slate-500 line-clamp-1 max-w-2xl">
                          {seq.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Middle: Metrics Strip */}
                  <div className="flex items-center gap-4 sm:gap-6 py-2.5 px-5 bg-[#F7F7F2] rounded-xl border border-[#E5E5DF] shrink-0">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        In Progress
                      </span>
                      <p className="text-base font-extrabold text-slate-900 mt-0.5">
                        {seq.activeSubscribers || 0}
                      </p>
                    </div>

                    <div className="h-7 w-px bg-slate-200" />

                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Avg Open Rate
                      </span>
                      <p className="text-base font-extrabold text-[#3a6e00] mt-0.5">
                        {seq.openRate || '0.0'}%
                      </p>
                    </div>

                    <div className="h-7 w-px bg-slate-200" />

                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Emails Sent
                      </span>
                      <p className="text-base font-extrabold text-purple-700 mt-0.5">
                        {seq.totalSent || 0}
                      </p>
                    </div>
                  </div>

                  {/* Right: Status & Actions */}
                  <div className="flex items-center gap-3 justify-between lg:justify-end shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleStatus(seq, e);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {isActive ? <Play className="w-3 h-3 fill-emerald-600" /> : <Pause className="w-3 h-3" />}
                      <span>{isActive ? 'Active' : 'Paused'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/sequences/${seq.id}`);
                      }}
                      className="px-4 py-2 bg-[#0B0B0B] hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 shadow-2xs group-hover:scale-102"
                    >
                      <span>Manage</span>
                      <span className="group-hover:translate-x-0.5 transition-transform">→</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => handleDelete(seq.id, e)}
                      className="p-2 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-xl border border-transparent hover:border-rose-200 transition-colors"
                      title="Delete sequence"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Grid Sequence Cards (Grid Mode) */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {sequences.map((seq) => {
              const isActive = seq.status === 'ACTIVE';
              const emailCount = seq._count?.emails || seq.emails?.length || 0;

              return (
                <div
                  key={seq.id}
                  onClick={() => router.push(`/sequences/${seq.id}`)}
                  className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-xs hover:shadow-md hover:border-[#8BE600]/80 cursor-pointer transition-all flex flex-col justify-between group"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 uppercase tracking-wider">
                        {emailCount} {emailCount === 1 ? 'Step' : 'Steps'}
                      </span>

                      <button
                        onClick={(e) => handleToggleStatus(seq, e)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {isActive ? <Play className="w-3 h-3 fill-emerald-600" /> : <Pause className="w-3 h-3" />}
                        <span>{isActive ? 'Active' : 'Paused'}</span>
                      </button>
                    </div>

                    <div>
                      <h3 className="font-extrabold text-base text-slate-900 group-hover:text-black group-hover:underline transition-colors">
                        {seq.name}
                      </h3>
                      {seq.description && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                          {seq.description}
                        </p>
                      )}
                    </div>

                    {/* Stats pills */}
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <div className="bg-[#F7F7F2] p-2.5 rounded-xl border border-[#E5E5DF]">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          In Progress
                        </span>
                        <p className="text-base font-extrabold text-slate-900 mt-0.5">
                          {seq.activeSubscribers}
                        </p>
                      </div>

                      <div className="bg-[#F7F7F2] p-2.5 rounded-xl border border-[#E5E5DF]">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                          Avg Open Rate
                        </span>
                        <p className="text-base font-extrabold text-[#3a6e00] mt-0.5">
                          {seq.openRate}%
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                    <span className="text-[11px]">{formatDate(seq.createdAt)}</span>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={(e) => handleDelete(seq.id, e)}
                        className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                        title="Delete sequence"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-slate-900 font-bold group-hover:translate-x-1 transition-transform">
                        Manage →
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Create Sequence Modal */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="New drip sequence"
        description="Automated chronological emails"
        icon={<ListOrdered />}
        size="md"
        dismissible={!creating}
      >
        <form onSubmit={handleCreateSequence} className="modal-form">
          <ModalBody className="space-y-4">
            <div>
              <label htmlFor="sequence-name" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Sequence Name
              </label>
              <input
                id="sequence-name"
                type="text"
                required
                placeholder="e.g. 5-Day Email Masterclass"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#8BE600]"
              />
            </div>

            <div>
              <label htmlFor="sequence-desc" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Description (Optional)
              </label>
              <textarea
                id="sequence-desc"
                rows={3}
                placeholder="What is the goal of this sequence?"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#8BE600]"
              />
            </div>
          </ModalBody>

          <ModalFooter>
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-5 py-2 text-xs font-bold rounded-xl bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
            >
              {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>Create & Open Builder</span>
            </button>
          </ModalFooter>
        </form>
      </Modal>
    </>
  );
}
