'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, RefreshCw, AlertCircle, CheckCircle2, Send, Users } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import { PresendChecklist } from '@/components/campaigns/PresendChecklist';
import { blocksContent, type PresendCheck } from '@/lib/deliverability/presend';

interface ResendUnopensModalProps {
  broadcastId: string;
  originalSubject: string;
  isOpen: boolean;
  onClose: () => void;
}

export function ResendUnopensModal({
  broadcastId,
  originalSubject,
  isOpen,
  onClose,
}: ResendUnopensModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [data, setData] = useState<{
    unopenedCount: number;
    suggestedSubject: string;
    totalRecipients: number;
    openedCount: number;
  } | null>(null);
  const [subject, setSubject] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<PresendCheck[]>([]);

  useEffect(() => {
    if (isOpen) {
      fetchUnopensInfo();
    }
  }, [isOpen, broadcastId]);

  const fetchUnopensInfo = async () => {
    setLoading(true);
    setError(null);
    setChecks([]);
    try {
      const res = await fetch(`/api/campaigns/${broadcastId}/resend-unopens`);
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
        setSubject(json.data.suggestedSubject || `Did you miss this? ${originalSubject}`);
      } else {
        setError(json.error || 'Failed to fetch unopens data');
      }
    } catch (e: any) {
      setError(e.message || 'Error loading unopens data');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!subject.trim()) {
      setError('Please provide a subject line');
      return;
    }

    setSubmitting(true);
    setError(null);
    setChecks([]);

    try {
      const res = await fetch(`/api/campaigns/${broadcastId}/resend-unopens`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject }),
      });

      const json = await res.json();
      if (json.success && json.resendBroadcastId) {
        onClose();
        router.push(`/campaigns/${json.resendBroadcastId}`);
        router.refresh();
      } else if (Array.isArray(json.checks)) {
        // Keep the form open, so a subject problem can be fixed here.
        setChecks(json.checks);
      } else {
        setError(json.error || 'Failed to dispatch resend');
      }
    } catch (e: any) {
      setError(e.message || 'Error sending resend');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      dismissible={!submitting}
      title="Resend to unopened subscribers"
      description="Kit-style 1-click re-engagement boost"
      icon={<RefreshCw />}
      size="lg"
    >
      <ModalBody className="space-y-5">
        {loading ? (
          <div className="py-12 text-center text-stone-400 text-sm flex flex-col items-center gap-2">
            <RefreshCw className="w-6 h-6 animate-spin text-[#2E9E5B]" />
            <span>Calculating unopened subscribers...</span>
          </div>
        ) : error ? (
          <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-100 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : (
          <>
            {/* Audience Summary Card */}
            <div className="bg-stone-50 border border-stone-200/80 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-medium text-stone-400 ">
                  Unopened Subscribers
                </span>
                <div className="flex items-center gap-2 mt-1">
                  <Users className="w-4 h-4 text-stone-700" />
                  <span className="text-2xl font-medium tracking-[-0.02em] text-[#1A1A1A]">{data?.unopenedCount || 0}</span>
                  <span className="text-xs text-stone-400">
                    of {data?.totalRecipients || 0} total recipients
                  </span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[11px] font-medium text-stone-400 ">
                  Original Opens
                </span>
                <p className="text-sm font-medium text-emerald-600 mt-1">{data?.openedCount || 0} opens</p>
              </div>
            </div>

            {data && data.unopenedCount === 0 ? (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                All recipients have already opened this broadcast, or no subscribed recipients remain unopened.
              </div>
            ) : (
              <div className="space-y-4">
                <PresendChecklist checks={checks} />
                {blocksContent(checks) && (
                  <p className="text-xs text-rose-700">
                    A resend uses the original email, which cannot be edited here. If the problem is in the email, copy
                    it into a new campaign and fix it there.
                  </p>
                )}
                <div>
                  <label htmlFor="resend-subject" className="block text-xs font-medium text-stone-700  mb-1.5">
                    New subject line
                  </label>
                  <p id="resend-subject-hint" className="text-[11px] text-stone-500 mb-2">
                    A different subject line catches attention from subscribers who ignored the first send.
                  </p>
                  <input
                    id="resend-subject"
                    aria-describedby="resend-subject-hint"
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Did you miss this? Original Subject"
                    className="w-full px-4 py-2.5 rounded-xl border border-stone-200 text-sm font-medium text-stone-900 focus:outline-hidden focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-transparent"
                  />
                </div>

                <div className="p-3.5 bg-blue-50/70 border border-blue-100 rounded-xl text-xs text-blue-800 leading-relaxed">
                  💡 <strong>Creator Best Practice:</strong> Resending to unopens with an updated question or urgent curiosity hook typically yields an additional <strong>20–35% more opens</strong> without bothering subscribers who already read it.
                </div>
              </div>
            )}
          </>
        )}
      </ModalBody>

      <ModalFooter>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-200/60 transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={loading || submitting || !data || data.unopenedCount === 0}
          onClick={handleResend}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-medium bg-[#1A1A1A] text-white hover:bg-black transition-all disabled:opacity-40 disabled:cursor-not-allowed "
        >
          {submitting ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Sending to {data?.unopenedCount || 0} Contacts...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Dispatch to {data?.unopenedCount || 0} Unopened Subscribers</span>
            </>
          )}
        </button>
      </ModalFooter>
    </Modal>
  );
}
