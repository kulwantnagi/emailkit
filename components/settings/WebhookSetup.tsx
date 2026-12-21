'use client';

import React, { useState } from 'react';
import { AlertCircle, Copy } from 'lucide-react';

const INPUT =
  'w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-[#1A1A1A] focus:bg-white';

function CopyRow({ label, value, masked }: { label: string; value: string; masked?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="text-xs font-medium text-stone-700 mb-1.5">{label}</p>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          readOnly
          type={masked ? 'password' : 'text'}
          value={value}
          aria-label={label}
          onFocus={(e) => e.currentTarget.select()}
          className={`${INPUT} flex-1`}
        />
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-stone-800 bg-[#F7F5F2] hover:bg-white border border-[#E9E4DD] rounded-xl transition-colors shrink-0"
        >
          <Copy className="w-4 h-4" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

function Steps({ children }: { children: React.ReactNode }) {
  return <ol className="mt-4 space-y-1.5 text-xs text-stone-600 leading-relaxed list-decimal pl-4">{children}</ol>;
}

/** How to connect the saved provider's bounce and complaint webhook, with the values to paste. */
export function WebhookSetup({
  provider,
  url,
  token,
  signingSecret,
  onSubmit,
}: {
  provider: string;
  url: string;
  token: string;
  signingSecret: { value: string; savedHint?: string; error?: string; onChange: (value: string) => void };
  onSubmit: (e: React.FormEvent) => void;
}) {
  if (provider === 'BREVO') {
    return (
      <div className="space-y-4">
        <CopyRow label="Webhook address" value={url} />
        <CopyRow label="Authentication token" value={token} masked />
        <Steps>
          <li>In Brevo, open Transactional → Settings → Webhook and add a new webhook with the address above.</li>
          <li>Under authentication, choose the token (header) method and paste the token.</li>
          <li>Tick Hard bounce, Soft bounce, Blocked, Invalid email and Complaint, then save.</li>
        </Steps>
        <p className="text-xs text-stone-500">
          Brevo does not sign its calls, so this token is the only proof they are genuine. Keep it private.
        </p>
      </div>
    );
  }

  if (provider === 'RESEND') {
    return (
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <CopyRow label="Webhook address" value={url} />
        <div>
          <label htmlFor="settings-resendWebhookSecret" className="block text-xs font-medium text-stone-700 mb-1.5">
            Signing secret <span className="text-rose-600">*</span>
          </label>
          <input
            id="settings-resendWebhookSecret"
            type="password"
            autoComplete="new-password"
            value={signingSecret.value}
            onChange={(e) => signingSecret.onChange(e.target.value)}
            placeholder={
              signingSecret.savedHint !== undefined
                ? `Saved${signingSecret.savedHint ? `, ends in ${signingSecret.savedHint}` : ''}. Type a new one to replace it.`
                : 'whsec_...'
            }
            aria-invalid={Boolean(signingSecret.error)}
            className={`${INPUT} ${signingSecret.error ? 'border-rose-300' : ''}`}
          />
          {signingSecret.error && (
            <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {signingSecret.error}
            </p>
          )}
        </div>
        <Steps>
          <li>In Resend, open Webhooks → Add endpoint and paste the address above.</li>
          <li>Select the events email.bounced and email.complained.</li>
          <li>Copy the endpoint&rsquo;s signing secret, paste it here and save.</li>
        </Steps>
        <p className="text-xs text-stone-500">
          {signingSecret.savedHint !== undefined
            ? 'Every call is checked against this secret; calls without a valid signature are refused.'
            : 'Until a signing secret is saved, calls from Resend are refused.'}
        </p>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <CopyRow label="Webhook address" value={url} masked />
      <Steps>
        <li>In AWS, create an SNS topic and add an HTTPS subscription with the address above. It confirms itself.</li>
        <li>On your SES identity, send Bounce and Complaint notifications to that topic.</li>
      </Steps>
      <p className="text-xs text-stone-500">
        Amazon&rsquo;s signature on every message is verified. The address also contains a private token that ties
        the calls to this installation, so treat it like a password.
      </p>
    </div>
  );
}
