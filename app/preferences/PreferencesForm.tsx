'use client';

import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';

export function PreferencesForm({
  email,
  signature,
  initialStatus,
}: {
  email: string;
  signature: string;
  initialStatus: string;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const change = async (action: 'subscribe' | 'unsubscribe') => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, s: signature, action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || 'Something went wrong. Please try again.');
      setStatus(data.status);
      setMessage(action === 'subscribe' ? 'You are subscribed again. Welcome back.' : 'You have been unsubscribed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const subscribed = status === 'SUBSCRIBED';
  const canResubscribe = status === 'UNSUBSCRIBED' || status === 'DORMANT';

  return (
    <div className="mt-7">
      <div className="rounded-2xl border border-[#E9E4DD] bg-[#F7F5F2]/60 p-5">
        <p className="text-sm font-medium text-[#1A1A1A]">
          {subscribed
            ? 'You are subscribed'
            : status === 'UNSUBSCRIBED'
              ? 'You are unsubscribed'
              : status === 'PENDING'
                ? 'Waiting for you to confirm'
                : status === 'DORMANT'
                ? 'Your emails are paused'
                : 'We can’t deliver to this address'}
        </p>
        <p className="mt-1 text-sm text-stone-600 leading-relaxed">
          {subscribed
            ? 'You receive our newsletters and updates at this address.'
            : status === 'UNSUBSCRIBED'
              ? 'We don’t send you any emails. You can come back whenever you like.'
              : status === 'DORMANT'
                ? 'You had not opened our emails for a while, so we stopped sending them. You can start them again.'
              : status === 'PENDING'
                ? 'Click the link in the confirmation email we sent you to start receiving our emails.'
                : 'Emails to this address have been bouncing, so we stopped sending to it.'}
        </p>
      </div>

      {message && (
        <div role="status" className="mt-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-xl">
          {message}
        </div>
      )}
      {error && (
        <div role="alert" className="mt-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
          {error}
        </div>
      )}

      {subscribed && (
        <button
          type="button"
          onClick={() => change('unsubscribe')}
          disabled={busy}
          className="mt-5 w-full flex items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 px-5 py-3 text-sm font-medium text-stone-800 transition-colors disabled:opacity-60"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          Unsubscribe from all emails
        </button>
      )}
      {canResubscribe && (
        <button
          type="button"
          onClick={() => change('subscribe')}
          disabled={busy}
          className="mt-5 w-full flex items-center justify-center gap-2 rounded-xl bg-[#1A1A1A] hover:bg-black px-5 py-3 text-sm font-medium text-white transition-colors disabled:opacity-60"
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          Resubscribe
        </button>
      )}
    </div>
  );
}
