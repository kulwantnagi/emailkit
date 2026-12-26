'use client';

import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, Loader2, RefreshCw } from 'lucide-react';

interface Check {
  key: string;
  label: string;
  state: 'pass' | 'warn' | 'fail' | 'unknown';
  detail: string;
}

const STATES = {
  pass: { text: 'Found', color: 'text-emerald-700' },
  warn: { text: 'Recommended', color: 'text-amber-700' },
  fail: { text: 'Needs attention', color: 'text-rose-700' },
  unknown: { text: 'Could not check', color: 'text-stone-500' },
};

/** SPF, DKIM and DMARC status (plus MAIL FROM and the account on SES) for the sending domain. Runs when asked, not on page load. */
export function SenderDomainCard() {
  const [loading, setLoading] = useState(false);
  const [domain, setDomain] = useState<string | null>(null);
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/settings/email/domain-check');
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'The check could not be run.');
      setDomain(data.domain);
      setChecks(data.checks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The check could not be run.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={run}
        disabled={loading}
        className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-stone-800 bg-[#F7F5F2] hover:bg-white border border-[#E9E4DD] rounded-xl transition-colors disabled:opacity-50"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
        {checks ? 'Check again' : 'Check my domain'}
      </button>

      {error && <p className="mt-3 text-xs text-rose-700">{error}</p>}

      {checks && (
        <ul className="mt-4 divide-y divide-stone-100 border border-stone-100 rounded-2xl">
          {checks.map((check) => (
            <li key={check.key} className="p-4 flex items-start gap-3">
              {check.state === 'pass' ? (
                <CheckCircle2 className="w-[18px] h-[18px] text-emerald-600 shrink-0 mt-0.5" />
              ) : check.state === 'fail' ? (
                <AlertTriangle className="w-[18px] h-[18px] text-rose-600 shrink-0 mt-0.5" />
              ) : check.state === 'warn' ? (
                <AlertTriangle className="w-[18px] h-[18px] text-amber-600 shrink-0 mt-0.5" />
              ) : (
                <HelpCircle className="w-[18px] h-[18px] text-stone-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-stone-900">
                  {check.label}{' '}
                  <span className={`ml-1 text-xs font-semibold ${STATES[check.state].color}`}>
                    {check.key === 'account' && check.state === 'pass' ? 'Ready' : STATES[check.state].text}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-stone-500 leading-relaxed break-words">{check.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {domain && <p className="mt-2 text-[11px] text-stone-400">Checked {domain} through public DNS{checks?.some((check) => check.key === 'account') ? ' and Amazon SES' : ''}. A campaign From address on another domain is checked when you send it.</p>}
    </div>
  );
}
