'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Copy, Webhook } from 'lucide-react';
import { toast } from '@/lib/ui/feedback';

const INPUT =
  'w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-[#1A1A1A] focus:bg-white';

/**
 * Copyable inbound leads webhook setup for Zapier, Pabbly Connect, Make, n8n, and custom forms.
 */
export function LeadsWebhookCard({ url }: { url: string }) {
  const [defaultTag, setDefaultTag] = useState('');
  const [defaultSource, setDefaultSource] = useState('');
  const [copied, setCopied] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);

  const builtUrl = (() => {
    try {
      const parsed = new URL(url);
      if (defaultTag.trim()) parsed.searchParams.set('tag', defaultTag.trim());
      if (defaultSource.trim()) parsed.searchParams.set('source', defaultSource.trim());
      return parsed.toString();
    } catch {
      return url;
    }
  })();

  const handleCopy = async () => {
    await navigator.clipboard.writeText(builtUrl);
    setCopied(true);
    toast.success('Webhook URL copied');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleVerify = async () => {
    setVerifying(true);
    try {
      const res = await fetch(builtUrl);
      const data = await res.json();
      if (res.ok && data.success) {
        setVerified(true);
        toast.success('Inbound leads webhook is active and ready');
      } else {
        toast.error(data.error || 'Webhook verification failed');
      }
    } catch {
      toast.error('Could not reach webhook endpoint');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium text-stone-700 mb-1.5">Webhook endpoint URL (POST or GET)</p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            readOnly
            type="text"
            value={builtUrl}
            aria-label="Inbound leads webhook URL"
            onFocus={(e) => e.currentTarget.select()}
            className={`${INPUT} flex-1`}
          />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-stone-800 bg-[#F7F5F2] hover:bg-white border border-[#E9E4DD] rounded-xl transition-colors shrink-0"
          >
            <Copy className="w-4 h-4" />
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            type="button"
            onClick={handleVerify}
            disabled={verifying}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#0B0B0B] bg-[#8BE600] hover:bg-[#7ED400] disabled:opacity-50 rounded-xl transition-colors shrink-0"
          >
            {verified ? <CheckCircle2 className="w-4 h-4" /> : <Webhook className="w-4 h-4" />}
            {verifying ? 'Testing…' : verified ? 'Ready' : 'Test URL'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-stone-700 mb-1">
            Auto-assign tag(s) <span className="text-stone-400 font-normal">(optional, comma-separated)</span>
          </label>
          <input
            type="text"
            value={defaultTag}
            onChange={(e) => setDefaultTag(e.target.value)}
            placeholder="e.g. zapier-lead, webinar"
            className={INPUT}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-stone-700 mb-1">
            Lead source label <span className="text-stone-400 font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={defaultSource}
            onChange={(e) => setDefaultSource(e.target.value)}
            placeholder="e.g. pabbly, zapier, typeform"
            className={INPUT}
          />
        </div>
      </div>

      <div className="rounded-xl bg-stone-50 border border-stone-200/80 p-3.5 text-xs text-stone-600 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="font-semibold text-stone-800">How to connect Zapier, Pabbly Connect, Make, or n8n:</p>
          <Link
            href="/webhooks"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1A1A1A] hover:underline"
          >
            Open full data mapping guide <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <ol className="list-decimal pl-4 space-y-1">
          <li>Add a <strong>Webhook / HTTP Request</strong> action with method <code className="bg-stone-200/70 px-1 rounded">POST</code> and paste the URL above.</li>
          <li>Set payload type to <strong>JSON</strong> or <strong>Form-Encoded</strong> and include <code className="bg-stone-200/70 px-1 rounded">email</code> (required).</li>
          <li>Optional fields: <code className="bg-stone-200/70 px-1 rounded">firstName</code>, <code className="bg-stone-200/70 px-1 rounded">lastName</code>, <code className="bg-stone-200/70 px-1 rounded">name</code>, <code className="bg-stone-200/70 px-1 rounded">phone</code>, <code className="bg-stone-200/70 px-1 rounded">tags</code>, and any custom fields.</li>
        </ol>
      </div>
    </div>
  );
}
