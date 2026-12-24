'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Loader2 } from 'lucide-react';

/** Shown on a campaign that was paused for its bounce, complaint or unsubscribe rate. */
export function PausedBanner({ broadcastId, reason }: { broadcastId: string; reason?: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const resume = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/campaigns/${broadcastId}/resume`, { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'The campaign could not be resumed.');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The campaign could not be resumed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-800">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
      <div className="flex-1 space-y-1">
        <p>Sending paused: {reason || 'a delivery limit was passed'}. Fix the cause, then resume.</p>
        {error && <p className="text-rose-700">{error}</p>}
      </div>
      <button
        onClick={resume}
        disabled={busy}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl font-medium text-xs bg-[#1A1A1A] hover:bg-black text-white transition-all disabled:opacity-60"
      >
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        <span>Resume sending</span>
      </button>
    </div>
  );
}
