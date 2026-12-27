'use client';

import React, { useEffect, useState } from 'react';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, Send } from 'lucide-react';
import { PROVIDERS, type EmailSettingsForm } from '@/lib/email/settings';
import { CLEANUP_DEFAULTS, LIMITS } from '@/lib/deliverability/limits';
import { SaveBar, SettingsInput, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card, Field, INPUT_CLASS, SECONDARY_BUTTON } from '../_components/ui';

function TestEmail() {
  const { isDirty } = useSettings();
  const [to, setTo] = useState('');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) {
      setResult({ success: false, message: 'Enter a valid email address to send the test to.' });
      return;
    }
    setTesting(true);
    setResult(null);
    try {
      const res = await fetch('/api/settings/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toEmail: to.trim() }),
      });
      const data = await res.json();
      setResult(data.success ? { success: true, message: data.message } : { success: false, message: data.error || 'Test delivery failed' });
    } catch (err) {
      setResult({ success: false, message: err instanceof Error ? err.message : 'Test delivery failed' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card title="Send a test email" description="Sends one real message with your saved settings.">
      {isDirty && (
        <p className="mb-3 text-xs text-amber-700 flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Save your changes first. The test uses the saved settings.
        </p>
      )}
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="email"
          aria-label="Test recipient email"
          placeholder="you@example.com"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className={`${INPUT_CLASS} border-stone-200 flex-1`}
        />
        <button type="button" onClick={send} disabled={testing} className={SECONDARY_BUTTON}>
          {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>Send test</span>
        </button>
      </div>
      {result && (
        <div
          role="status"
          className={`mt-3 p-3.5 rounded-2xl text-xs flex items-start gap-2 ${
            result.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          {result.success ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />}
          <span className="break-words min-w-0">{result.message}</span>
        </div>
      )}
    </Card>
  );
}

/** Red banner while all marketing sending is stopped. The lift route only accepts admins. */
function SendingStopBanner() {
  const [reason, setReason] = useState<string | null | undefined>(undefined); // undefined: not loaded, null: not stopped
  const [canLift, setCanLift] = useState(false);
  const [lifting, setLifting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    fetch('/api/settings/sending-stop')
      .then((res) => res.json())
      .then((json) => {
        if (live && json.success) setCanLift(Boolean(json.data.canLift));
        if (live && json.success) setReason(json.data.stopped ? json.data.reason ?? 'rates passed the safe limit' : null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const lift = async () => {
    setLifting(true);
    setError('');
    try {
      const res = await fetch('/api/settings/sending-stop', { method: 'DELETE' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'Could not lift the stop.');
      setReason(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not lift the stop.');
    } finally {
      setLifting(false);
    }
  };

  if (!reason) return null;
  return (
    <div role="alert" className="mb-4 p-4 rounded-2xl text-sm flex flex-col sm:flex-row sm:items-center gap-3 bg-rose-50 text-rose-800 border border-rose-200">
      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="break-words">
          All marketing sending is stopped: {reason}. Find and fix the cause (a bad import, a broken form) before lifting the stop.
        </p>
        {error && <p className="mt-1 text-xs">{error}</p>}
      </div>
      {canLift && (
        <button type="button" onClick={lift} disabled={lifting} className={SECONDARY_BUTTON}>
          {lifting && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>Lift the stop</span>
        </button>
      )}
    </div>
  );
}

type Pace = {
  applies: boolean;
  perMinute?: number;
  maxSendRate?: number;
  remaining24h?: number | null;
  error?: string;
  /** Why nothing can be sent right now, e.g. the daily quota is used up. */
  reason?: string;
};

/** Batch size for SES: Automatic (from the account's limits) or a fixed number. */
function SesBatchSize() {
  const { form, errors, update } = useSettings();
  const automatic = form.sendBatchSize === 0;
  const [pace, setPace] = useState<Pace | null>(null);
  // What the fixed-number box shows. Only a whole number from 1 to 500 reaches the form, so
  // clearing the box never turns into 0 (Automatic) and never saves an empty value.
  const [text, setText] = useState(String(form.sendBatchSize));

  useEffect(() => {
    if (!automatic) setText((current) => (Number(current) === form.sendBatchSize ? current : String(form.sendBatchSize)));
  }, [automatic, form.sendBatchSize]);
  const textValid = /^\d+$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= 500;

  useEffect(() => {
    if (!automatic) return;
    let live = true;
    fetch('/api/settings/email/pace')
      .then((res) => res.json())
      .then((json) => {
        if (live && json.success) setPace(json.data);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [automatic]);

  const live = (() => {
    if (!automatic || !pace?.applies) return null;
    if (pace.error) {
      return `Couldn't read your SES limits: ${pace.error}. Add ses:GetAccount to the IAM policy. Sending uses 40 a minute until then.`;
    }
    if (pace.reason) return pace.reason;
    const left = pace.remaining24h == null ? 'no daily limit' : `${pace.remaining24h.toLocaleString('en-US')} left today`;
    return `Up to ${pace.perMinute?.toLocaleString('en-US')} emails a minute (SES rate ${pace.maxSendRate}/s, ${left})`;
  })();

  return (
    <Field id="settings-sendBatchSize" label="Emails per minute" required error={errors.sendBatchSize}>
      <div className="space-y-2 max-w-md">
        <select
          id="settings-sendBatchSize"
          value={automatic ? 'auto' : 'fixed'}
          onChange={(e) => update('sendBatchSize', e.target.value === 'auto' ? 0 : 40)}
          className={`${INPUT_CLASS} border-stone-200`}
        >
          <option value="auto">Automatic (from Amazon SES limits)</option>
          <option value="fixed">A fixed number</option>
        </select>
        {!automatic && (
          <input
            type="number"
            min={1}
            max={500}
            aria-label="Emails per minute"
            value={text}
            onChange={(e) => {
              const raw = e.target.value;
              setText(raw);
              const n = Number(raw);
              if (/^\d+$/.test(raw.trim()) && n >= 1 && n <= 500) update('sendBatchSize', n);
            }}
            onBlur={() => {
              if (!textValid) setText(String(form.sendBatchSize));
            }}
            aria-invalid={!textValid || Boolean(errors.sendBatchSize)}
            className={`${INPUT_CLASS} ${errors.sendBatchSize || !textValid ? 'border-rose-300' : 'border-stone-200'}`}
          />
        )}
        {!automatic && !textValid && (
          <p className="text-xs text-rose-600">Enter a number from 1 to 500. Until then {form.sendBatchSize} is kept.</p>
        )}
        {live && (
          <p role="status" className={`text-xs ${pace?.error || pace?.reason ? 'text-amber-700' : 'text-stone-500'}`}>
            {live}
          </p>
        )}
      </div>
    </Field>
  );
}

type PostmasterStatus = {
  configured: boolean;
  connected: boolean;
  canConnect: boolean;
  domain?: string;
  lastSpamRate?: number | null;
  lastDataDate?: string | null;
  confirmedAt?: string | null;
  lastReadAt?: string | null;
  lastError?: string | null;
};

const POSTMASTER_OUTCOMES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: 'Postmaster Tools is connected. The first read runs at 06:00 UTC; confirm it here before EmailKit acts on it.' },
  denied: { ok: false, text: 'Google access was not granted. Press Connect to try again.' },
  invalid_state: { ok: false, text: 'The Google sign-in expired or was not started here. Press Connect to try again.' },
  not_configured: { ok: false, text: 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first.' },
  no_domain: { ok: false, text: 'Save a From address first. Its domain is the one EmailKit reads.' },
  error: { ok: false, text: 'Could not connect to Google. Press Connect to try again.' },
};

const asPercent = (rate: number) => `${(rate * 100).toFixed(2)}%`;

/** Gmail's spam rate from Google Postmaster Tools, read once a day. */
function GmailSpamRate() {
  const [status, setStatus] = useState<PostmasterStatus | null>(null);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');

  const confirm = async () => {
    setConfirming(true);
    setConfirmError('');
    try {
      const res = await fetch('/api/postmaster/confirm', { method: 'POST' });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || 'Could not confirm.');
      setStatus((s) => (s ? { ...s, confirmedAt: new Date().toISOString() } : s));
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : 'Could not confirm.');
    } finally {
      setConfirming(false);
    }
  };

  useEffect(() => {
    let live = true;
    const key = new URLSearchParams(window.location.search).get('postmaster');
    if (key && POSTMASTER_OUTCOMES[key]) setOutcome(POSTMASTER_OUTCOMES[key]);
    fetch('/api/postmaster/status')
      .then((res) => res.json())
      .then((json) => {
        if (live && json.success) setStatus(json.data);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  return (
    <Card
      title="Gmail spam rate"
      description={`Read daily from Google Postmaster Tools. Once you confirm the figure, at ${asPercent(LIMITS.postmaster.pause)} sending campaigns pause and at ${asPercent(LIMITS.postmaster.block)} all marketing sending stops.`}
    >
      {outcome && (
        <div
          role="status"
          className={`mb-3 p-3.5 rounded-2xl text-xs flex items-start gap-2 ${
            outcome.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          {outcome.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />}
          <span className="break-words min-w-0">{outcome.text}</span>
        </div>
      )}
      {!status ? (
        <p className="text-xs text-stone-500">Loading…</p>
      ) : !status.configured ? (
        <p className="text-xs text-stone-500 leading-relaxed">
          Not set up. Add a Google OAuth client as <span className="font-mono">GOOGLE_CLIENT_ID</span> and{' '}
          <span className="font-mono">GOOGLE_CLIENT_SECRET</span>, then connect here. The README has the steps.
        </p>
      ) : !status.connected ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="text-xs text-stone-500 leading-relaxed flex-1">
            Not connected. Verify your sending domain in Postmaster Tools first, then sign in with that Google account.
          </p>
          {status.canConnect ? (
            <a href="/api/postmaster/connect" className={SECONDARY_BUTTON}>
              Connect Google Postmaster Tools
            </a>
          ) : (
            <p className="text-xs text-stone-500">An admin can connect it.</p>
          )}
        </div>
      ) : (
        <div className="space-y-2 text-sm text-stone-700">
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <dt className="text-xs text-stone-500">Domain</dt>
              <dd className="font-mono break-all">{status.domain}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">Spam rate</dt>
              <dd>
                {status.lastSpamRate == null ? 'Not read yet' : asPercent(status.lastSpamRate)}
                {status.lastDataDate && <span className="text-xs text-stone-500"> on {status.lastDataDate}</span>}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500">Last read</dt>
              <dd>{status.lastReadAt ? new Date(status.lastReadAt).toLocaleString() : 'Not yet'}</dd>
            </div>
          </dl>
          {!status.confirmedAt && status.lastSpamRate != null && (
            <div className="p-3.5 rounded-2xl text-xs bg-amber-50 text-amber-800 border border-amber-200 flex flex-col sm:flex-row sm:items-center gap-3">
              <span className="flex-1 min-w-0 break-words">
                Check this matches postmaster.google.com (shown as {asPercent(status.lastSpamRate)}). Until an admin confirms
                it, EmailKit only shows the rate and never pauses or stops sending. Confirming acts on this figure at once.
                {confirmError && <span className="block mt-1">{confirmError}</span>}
              </span>
              {status.canConnect && (
                <button type="button" onClick={confirm} disabled={confirming} className={SECONDARY_BUTTON}>
                  {confirming && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Confirm</span>
                </button>
              )}
            </div>
          )}
          {!status.confirmedAt && status.lastSpamRate == null && (
            <p className="text-xs text-stone-500">The first read runs at 06:00 UTC. You then confirm it here before EmailKit acts on it.</p>
          )}
          {status.lastError && (
            <p role="status" className="text-xs text-amber-700 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="break-words min-w-0">Last read failed: {status.lastError}</span>
            </p>
          )}
          {status.canConnect && (
            <a href="/api/postmaster/connect" className="text-xs text-stone-500 underline hover:text-stone-800">
              Connect again
            </a>
          )}
        </div>
      )}
    </Card>
  );
}

/** Automatic list cleanup: who counts as no longer reading, and whether they are asked and then set aside. */
function ListCleanup() {
  const { form, errors, update, isDirty } = useSettings();
  const [preview, setPreview] = useState<{ due: number; perDay: number } | null>(null);

  // Read again after a save: the count follows the saved numbers.
  useEffect(() => {
    if (isDirty) return;
    let live = true;
    fetch('/api/settings/cleanup')
      .then((res) => res.json())
      .then((json) => {
        if (live && json.success) setPreview(json.data);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [isDirty]);

  const number = (field: 'cleanupIssues' | 'cleanupDays', label: string) => (
    <Field id={`settings-${field}`} label={label} error={errors[field]}>
      <input
        id={`settings-${field}`}
        type="number"
        min={1}
        value={form[field] || ''}
        onChange={(e) => update(field, Math.floor(Number(e.target.value)) || 0)}
        aria-invalid={Boolean(errors[field])}
        className={`${INPUT_CLASS} ${errors[field] ? 'border-rose-300' : 'border-stone-200'}`}
      />
    </Field>
  );

  return (
    <Card
      title="List cleanup"
      description={`Readers who stop reading get one email asking if they still want your emails. With no open or click in ${CLEANUP_DEFAULTS.graceDays} days they become dormant, and get no more marketing until they engage or sign up again.`}
    >
      {!form.trackOpens && !form.trackClicks && (
        <p role="status" className="mb-3 text-xs text-amber-700">
          Open and click tracking are both off, so cleanup does nothing. Turn one on under Settings → Tracking.
        </p>
      )}
      <label className="flex items-center gap-2 text-sm text-stone-700">
        <input type="checkbox" checked={form.cleanupEnabled} onChange={(e) => update('cleanupEnabled', e.target.checked)} />
        Clean up the list automatically
      </label>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        {number('cleanupIssues', 'Campaigns ignored')}
        {number('cleanupDays', 'Days without an open or click')}
      </div>
      <p className="mt-3 text-xs text-stone-500">
        Someone who never opened anything is asked after {CLEANUP_DEFAULTS.neverEngaged.issues} campaigns and{' '}
        {CLEANUP_DEFAULTS.neverEngaged.days} days. The email needs a postal address saved under Footer &amp; address.
      </p>
      {preview && (
        <p role="status" className="mt-2 text-xs text-stone-700">
          Contacts due to be asked now: {preview.due.toLocaleString('en-US')}. At most{' '}
          {preview.perDay.toLocaleString('en-US')} are asked a day, and the rest wait for later days.
        </p>
      )}
    </Card>
  );
}

export default function DeliverySettingsPage() {
  const { form, errors, update, save } = useSettings();

  return (
    <>
      <PageIntro slug="delivery" />
      <SendingStopBanner />
      <form onSubmit={save} noValidate>
        <Card>
          <RadioGroup
            aria-label="Delivery provider"
            value={form.provider}
            onValueChange={(next) => {
              if (next) update('provider', next as EmailSettingsForm['provider']);
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            {PROVIDERS.map((p) => (
              <label
                key={p.id}
                className="cursor-pointer text-left p-4 rounded-2xl border border-stone-200 text-stone-700 transition-colors hover:bg-stone-50 has-[[data-checked]]:border-[#1A1A1A] has-[[data-checked]]:bg-[#E9F4EC] has-[[data-checked]]:text-[#1A1A1A] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#1F7A43]"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm">{p.name}</span>
                  <Radio value={p.id}>
                    <RadioIndicator />
                  </Radio>
                </span>
                <span className="text-xs text-stone-500 mt-0.5 block">{p.description}</span>
              </label>
            ))}
          </RadioGroup>

          {form.provider === 'SES' && (
            <div className="mt-6 pt-6 border-t border-stone-100 space-y-4">
              <p className="text-xs text-stone-500 leading-relaxed">
                Use an IAM user allowed <span className="font-mono">ses:SendEmail</span>,{' '}
                <span className="font-mono">ses:GetAccount</span> (read for the Automatic batch size and the domain check) and{' '}
                <span className="font-mono">ses:GetEmailIdentity</span> (domain check). Your From address or its
                domain must be verified in the same region.
              </p>
              <p className="text-xs text-stone-500 leading-relaxed">
                Campaign auto-pause and the 7-day sending stop work only when SES bounce and complaint events reach EmailKit
                through SNS. Set that up under Settings → Domain. Without it the rates stay at 0 and neither ever fires. Also publish
                Delivery, DeliveryDelay, Reject and Rendering Failure events to the same SNS topic, so EmailKit can show what was
                delivered, delayed or refused.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field id="settings-sesAccessKeyId" label="Access key ID" required error={errors.sesAccessKeyId}>
                  <SettingsInput field="sesAccessKeyId" placeholder="AKIA..." mono />
                </Field>
                <Field id="settings-sesSecretAccessKey" label="Secret access key" required error={errors.sesSecretAccessKey}>
                  <SettingsInput field="sesSecretAccessKey" mono secret />
                </Field>
                <Field id="settings-sesRegion" label="AWS region" required error={errors.sesRegion}>
                  <SettingsInput field="sesRegion" placeholder="us-east-1" mono />
                </Field>
                <Field
                  id="settings-sesConfigurationSet"
                  label="Configuration set"
                  hint="Only needed if you track SES events with one."
                  error={errors.sesConfigurationSet}
                >
                  <SettingsInput field="sesConfigurationSet" placeholder="my-configuration-set" mono />
                </Field>
              </div>
              <SesBatchSize />
            </div>
          )}

          {form.provider === 'RESEND' && (
            <div className="mt-6 pt-6 border-t border-stone-100">
              <Field id="settings-resendApiKey" label="Resend API key" required error={errors.resendApiKey}>
                <SettingsInput field="resendApiKey" placeholder="re_..." mono secret />
              </Field>
            </div>
          )}

          {form.provider === 'BREVO' && (
            <div className="mt-6 pt-6 border-t border-stone-100">
              <Field id="settings-brevoApiKey" label="Brevo API key (v3)" required error={errors.brevoApiKey}>
                <SettingsInput field="brevoApiKey" placeholder="xkeysib-..." mono secret />
              </Field>
            </div>
          )}
        </Card>
        <div className="mt-4">
          <ListCleanup />
        </div>
      </form>
      <SaveBar always />
      <TestEmail />
      <GmailSpamRate />
    </>
  );
}
