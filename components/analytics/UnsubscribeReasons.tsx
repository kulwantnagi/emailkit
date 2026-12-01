'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, MessageSquareText, UserMinus } from 'lucide-react';
import { formatDate } from '@/lib/utils';

interface Row {
  key: string;
  label: string;
  count: number;
  percent: number;
}

interface Report {
  unsubscribed: number;
  responses: number;
  responseRate: number;
  reasons: Row[];
  frequencies: Row[];
  comments: Array<{ id: string; email: string; reason: string; comment: string; at: string }>;
}

function Bars({ rows, color }: { rows: Row[]; color: string }) {
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="font-semibold text-slate-800">{row.label}</span>
            <span className="text-slate-500 shrink-0">
              <span className="font-bold text-slate-900">{row.count}</span> ({row.percent}%)
            </span>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-slate-100 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${row.percent}%`, backgroundColor: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Why people unsubscribe: the answers collected on the unsubscribe page. */
export function UnsubscribeReasons() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/analytics/unsubscribes')
      .then((res) => res.json())
      .then((data) => {
        if (!data.success) throw new Error(data.error || 'Failed to load');
        setReport(data.data);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load'));
  }, []);

  return (
    <section className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 shrink-0">
            <UserMinus className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-slate-900">Why people unsubscribe</h3>
            <p className="text-xs text-slate-500">Answers from the survey on the unsubscribe page.</p>
          </div>
        </div>
        {report && (
          <p className="text-xs text-slate-500">
            <span className="font-bold text-slate-900">{report.responses}</span> answered out of{' '}
            <span className="font-bold text-slate-900">{report.unsubscribed}</span> unsubscribed ({report.responseRate}%)
          </p>
        )}
      </div>

      {error ? (
        <p className="text-xs text-rose-700">The report could not be loaded: {error}</p>
      ) : !report ? (
        <div className="py-8 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
        </div>
      ) : report.responses === 0 ? (
        <p className="text-sm text-slate-500 py-4">
          Nobody has answered the survey yet. Answers appear here as people unsubscribe.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">Reason</h4>
              <Bars rows={report.reasons} color="#e11d48" />
            </div>
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                How often they wanted to hear from you
              </h4>
              <Bars rows={report.frequencies} color="#518a00" />
            </div>
          </div>

          {report.comments.length > 0 && (
            <div>
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                <MessageSquareText className="w-3.5 h-3.5" />
                Latest comments
              </h4>
              <ul className="divide-y divide-slate-100">
                {report.comments.map((c) => (
                  <li key={c.id} className="py-3">
                    <p className="text-sm text-slate-800 leading-relaxed break-words">“{c.comment}”</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {c.email} · {c.reason} · {formatDate(c.at)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
