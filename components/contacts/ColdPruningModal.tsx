'use client';

import React, { useState, useEffect } from 'react';
import { askConfirm, toast } from '@/lib/ui/feedback';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import {
  Snowflake,
  AlertTriangle,
  UserX,
  Tag as TagIcon,
  Trash2,
  Send,
  Loader2,
  CheckCircle2,
} from 'lucide-react';

interface ColdPruningModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  availableSequences?: Array<{ id: string; name: string }>;
}

export function ColdPruningModal({
  isOpen,
  onClose,
  onSuccess,
  availableSequences = [],
}: ColdPruningModalProps) {
  const [loadingCount, setLoadingCount] = useState(true);
  const [coldCount, setColdCount] = useState(0);
  const [action, setAction] = useState<'UNSUBSCRIBE' | 'TAG' | 'SEQUENCE' | 'DELETE'>('UNSUBSCRIBE');
  const [selectedSequenceId, setSelectedSequenceId] = useState('');
  const [processing, setProcessing] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchColdCount();
      setResultMessage(null);
    }
  }, [isOpen]);

  const fetchColdCount = async () => {
    setLoadingCount(true);
    try {
      const res = await fetch('/api/contacts/cold-pruning');
      const data = await res.json();
      if (data.success) {
        setColdCount(data.totalColdCount);
      }
    } catch (err) {
      console.error('Error fetching cold count:', err);
    } finally {
      setLoadingCount(false);
    }
  };

  const handleExecute = async () => {
    if (coldCount === 0) return;

    if (action === 'DELETE') {
      const ok = await askConfirm({
        title: `Permanently delete ${coldCount.toLocaleString()} cold subscriber${coldCount === 1 ? '' : 's'}?`,
        description: 'They’re removed from your list and their tags are cleared. This can’t be undone.',
        confirmLabel: 'Delete permanently',
      });
      if (!ok) return;
    }

    if (action === 'SEQUENCE' && !selectedSequenceId) {
      toast.warning('Please select a re-engagement sequence.');
      return;
    }

    setProcessing(true);
    try {
      const res = await fetch('/api/contacts/cold-pruning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          sequenceId: action === 'SEQUENCE' ? selectedSequenceId : undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setResultMessage(data.message || 'Action executed successfully.');
        onSuccess();
        setTimeout(() => {
          onClose();
        }, 1800);
      } else {
        toast.error(data.error || 'Failed to process cold subscribers');
      }
    } catch {
      toast.error('Error executing cold pruning action');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      dismissible={!processing}
      title="Cold subscriber pruning"
      description="Protect deliverability & clean inactive subscribers"
      icon={<Snowflake />}
      size="lg"
    >
      <ModalBody className="space-y-5">
        {/* Status Callout */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              Identified Cold Subscribers
            </span>
            <p className="text-2xl font-black text-slate-900 mt-0.5">
              {loadingCount ? '...' : coldCount}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Subscribers inactive for over 90 days or &gt;30 days without opening any email.
            </p>
          </div>
          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-cyan-600 shadow-2xs">
            <Snowflake className="w-6 h-6" aria-hidden="true" />
          </div>
        </div>

        {resultMessage ? (
          <div role="status" className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-800 text-xs font-semibold">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{resultMessage}</span>
          </div>
        ) : (
          <fieldset className="space-y-3">
            <legend className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Choose Action to Perform
            </legend>

            <div className="space-y-2">
              <label
                onClick={() => setAction('UNSUBSCRIBE')}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  action === 'UNSUBSCRIBE'
                    ? 'border-cyan-500 bg-cyan-50/40 shadow-xs'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="coldAction"
                  checked={action === 'UNSUBSCRIBE'}
                  onChange={() => setAction('UNSUBSCRIBE')}
                  className="mt-0.5 text-cyan-600"
                />
                <div>
                  <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <UserX className="w-3.5 h-3.5 text-cyan-700" aria-hidden="true" />
                    Unsubscribe Cold Subscribers (Recommended)
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Safely preserves history while removing them from future broadcast sends to boost open rates and sender score.
                  </p>
                </div>
              </label>

              <label
                onClick={() => setAction('TAG')}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  action === 'TAG'
                    ? 'border-indigo-500 bg-indigo-50/40 shadow-xs'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="coldAction"
                  checked={action === 'TAG'}
                  onChange={() => setAction('TAG')}
                  className="mt-0.5 text-indigo-600"
                />
                <div>
                  <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <TagIcon className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                    Tag as "Cold Subscribers"
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Attaches a "Cold Subscribers" tag so you can filter or inspect them before taking action.
                  </p>
                </div>
              </label>

              <label
                onClick={() => setAction('SEQUENCE')}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  action === 'SEQUENCE'
                    ? 'border-emerald-500 bg-emerald-50/40 shadow-xs'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="coldAction"
                  checked={action === 'SEQUENCE'}
                  onChange={() => setAction('SEQUENCE')}
                  className="mt-0.5 text-emerald-600"
                />
                <div className="flex-1">
                  <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    Enroll in Re-engagement Sequence
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Send an automated "Are you still interested?" win-back campaign.
                  </p>
                  {action === 'SEQUENCE' && (
                    <div className="mt-2.5">
                      <select
                        aria-label="Re-engagement sequence"
                        value={selectedSequenceId}
                        onChange={(e) => setSelectedSequenceId(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="">Select a sequence...</option>
                        {availableSequences.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </label>

              <label
                onClick={() => setAction('DELETE')}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  action === 'DELETE'
                    ? 'border-rose-500 bg-rose-50/40 shadow-xs'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name="coldAction"
                  checked={action === 'DELETE'}
                  onChange={() => setAction('DELETE')}
                  className="mt-0.5 text-rose-600"
                />
                <div>
                  <p className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                    <Trash2 className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                    Permanently Delete Cold Subscribers
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Irreversibly deletes contact records from the database.
                  </p>
                </div>
              </label>
            </div>
          </fieldset>
        )}
      </ModalBody>

      <ModalFooter>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={processing || coldCount === 0 || !!resultMessage}
          onClick={handleExecute}
          className="px-5 py-2 text-xs font-bold rounded-xl bg-[#0B0B0B] text-white hover:bg-black transition-all disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
        >
          {processing && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
          <span>Execute Action</span>
        </button>
      </ModalFooter>
    </Modal>
  );
}
