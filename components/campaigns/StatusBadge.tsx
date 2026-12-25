import React from 'react';

const STYLES: Record<string, { label: string; className: string }> = {
  DRAFT: { label: 'Draft', className: 'bg-stone-100 text-stone-700 border-stone-200' },
  SCHEDULED: { label: 'Scheduled', className: 'bg-violet-50 text-violet-700 border-violet-200' },
  SENDING: { label: 'Sending', className: 'bg-blue-50 text-blue-700 border-blue-200' },
  PAUSED: { label: 'Paused', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  SENT: { label: 'Sent', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  FAILED: { label: 'Failed', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  CANCELLED: { label: 'Cancelled', className: 'bg-amber-50 text-amber-800 border-amber-200' },
};

/** Campaign status pill, shared by the campaign list and the campaign report. */
export function CampaignStatusBadge({ status }: { status: string }) {
  const style = STYLES[status] ?? { label: status, className: 'bg-stone-100 text-stone-700 border-stone-200' };
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${style.className}`}>
      {style.label}
    </span>
  );
}
