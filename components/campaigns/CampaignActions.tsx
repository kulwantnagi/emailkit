'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RefreshCw, CornerDownRight, Loader2, XCircle } from 'lucide-react';
import { ResendUnopensModal } from './ResendUnopensModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface CampaignActionsProps {
  broadcast: {
    id: string;
    title?: string | null;
    subject: string;
    status: string;
    isResend: boolean;
    resendParentId?: string | null;
    recipientsCount: number;
    openedCount: number;
  };
  childResends?: Array<{
    id: string;
    subject: string;
    status: string;
    openedCount: number;
    recipientsCount: number;
    createdAt: string | Date;
  }>;
}

export function CampaignActions({ broadcast }: CampaignActionsProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const canResend = broadcast.status === 'SENT' && !broadcast.isResend;
  const canCancel = broadcast.status === 'SCHEDULED' || broadcast.status === 'SENDING';
  const isSending = broadcast.status === 'SENDING';

  // While a campaign is going out, keep the numbers on the page current.
  useEffect(() => {
    if (!isSending) return;
    const timer = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(timer);
  }, [isSending, router]);

  const cancelCampaign = async () => {
    const res = await fetch(`/api/campaigns/${broadcast.id}/cancel`, { method: 'POST' });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) throw new Error(data?.error || 'The campaign could not be cancelled.');
    router.refresh();
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        {broadcast.isResend && broadcast.resendParentId && (
          <Link
            href={`/campaigns/${broadcast.resendParentId}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors"
          >
            <CornerDownRight className="w-3.5 h-3.5" />
            <span>View Original Broadcast</span>
          </Link>
        )}

        {isSending && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Sending in batches…
          </span>
        )}

        {canCancel && (
          <button
            onClick={() => setConfirmCancel(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors"
          >
            <XCircle className="w-4 h-4" />
            <span>{broadcast.status === 'SCHEDULED' ? 'Cancel schedule' : 'Stop sending'}</span>
          </button>
        )}

        {canResend && (
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] shadow-xs transition-all active:scale-95"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Resend to Unopens</span>
          </button>
        )}
      </div>

      {modalOpen && (
        <ResendUnopensModal
          broadcastId={broadcast.id}
          originalSubject={broadcast.subject}
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
        />
      )}

      <ConfirmDialog
        isOpen={confirmCancel}
        title={broadcast.status === 'SCHEDULED' ? 'Cancel this scheduled campaign?' : 'Stop sending this campaign?'}
        description={
          broadcast.status === 'SCHEDULED'
            ? 'It will not be sent. You can create it again from a new campaign.'
            : 'Emails that have already gone out stay sent. Everyone not yet reached will not receive it. This cannot be resumed.'
        }
        confirmLabel={broadcast.status === 'SCHEDULED' ? 'Cancel schedule' : 'Stop sending'}
        cancelLabel="Keep it"
        onConfirm={cancelCampaign}
        onClose={() => setConfirmCancel(false)}
      />
    </>
  );
}
