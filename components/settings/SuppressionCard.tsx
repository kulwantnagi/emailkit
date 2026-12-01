'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

interface Entry {
  id: string;
  email: string;
  reason: string;
  createdAt: string;
}

const REASON_LABEL: Record<string, string> = {
  UNSUBSCRIBED: 'Unsubscribed',
  BOUNCED: 'Bounced',
  COMPLAINT: 'Spam complaint',
  MANUAL: 'Added by hand',
};

/** The suppression list: addresses that are never emailed and never re-added by an import. */
export function SuppressionCard() {
  const [total, setTotal] = useState<number | null>(null);
  const [byReason, setByReason] = useState<Record<string, number>>({});
  const [entries, setEntries] = useState<Entry[]>([]);
  const [query, setQuery] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toRemove, setToRemove] = useState<Entry | null>(null);

  const load = useCallback(async (q: string) => {
    try {
      const res = await fetch(`/api/suppressions?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Failed to load the list.');
      setTotal(data.total);
      setByReason(data.byReason || {});
      setEntries(data.entries || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the list.');
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => load(query), 250);
    return () => clearTimeout(timer);
  }, [query, load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/suppressions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: newEmail }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'The address could not be added.');
      setNewEmail('');
      await load(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The address could not be added.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (entry: Entry) => {
    const res = await fetch(`/api/suppressions?email=${encodeURIComponent(entry.email)}`, { method: 'DELETE' });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) throw new Error(data?.error || 'The address could not be removed.');
    await load(query);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="px-3 py-1 rounded-full bg-[#8BE600]/15 border border-[#8BE600]/30 text-[#1B3600] font-bold">
          {total === null ? '…' : total} address{total === 1 ? '' : 'es'}
        </span>
        {Object.entries(byReason).map(([reason, count]) => (
          <span key={reason} className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
            {REASON_LABEL[reason] || reason}: {count}
          </span>
        ))}
        <a
          href="/api/suppressions?format=csv"
          className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 font-bold text-slate-700 hover:bg-slate-50"
        >
          <Download className="w-3.5 h-3.5" />
          Download CSV
        </a>
      </div>

      <form onSubmit={add} className="flex flex-col sm:flex-row gap-2">
        <input
          type="email"
          required
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          placeholder="Add an address that must never be emailed"
          aria-label="Address to suppress"
          className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600] focus:bg-white"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-800 bg-[#F7F7F2] hover:bg-white border border-[#E5E5DF] rounded-xl transition-colors disabled:opacity-50 shrink-0"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          Add
        </button>
      </form>

      {error && <p className="text-xs text-rose-700">{error}</p>}

      {(total ?? 0) > 0 && (
        <>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the list"
              aria-label="Search suppressed addresses"
              className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600]"
            />
          </div>
          <ul className="divide-y divide-slate-100 border border-slate-100 rounded-2xl">
            {entries.length === 0 ? (
              <li className="p-4 text-xs text-slate-500">No address matches that search.</li>
            ) : (
              entries.map((entry) => (
                <li key={entry.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 break-all">{entry.email}</p>
                    <p className="text-[11px] text-slate-400">
                      {REASON_LABEL[entry.reason] || entry.reason} · {formatDate(entry.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setToRemove(entry)}
                    aria-label={`Remove ${entry.email} from the suppression list`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))
            )}
          </ul>
          {(total ?? 0) > entries.length && !query && (
            <p className="text-[11px] text-slate-400">Showing the latest {entries.length}. Search or download for the rest.</p>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={toRemove !== null}
        title="Remove from the suppression list?"
        description={
          <>
            <span className="font-semibold text-slate-900">{toRemove?.email}</span> could then be added and emailed
            again.
            {toRemove && (toRemove.reason === 'BOUNCED' || toRemove.reason === 'COMPLAINT')
              ? ' It is here because mail to it bounced or was reported as spam, so sending to it again can hurt your sender reputation.'
              : ''}
          </>
        }
        confirmLabel="Remove"
        onConfirm={() => (toRemove ? remove(toRemove) : undefined)}
        onClose={() => setToRemove(null)}
      />
    </div>
  );
}
