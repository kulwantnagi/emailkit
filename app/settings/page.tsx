'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import Link from 'next/link';
import { Header } from '@/components/Header';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  Ban,
  CheckCircle2,
  Circle,
  Gauge,
  Globe,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  MousePointerClick,
  Save,
  Send,
  Server,
  ShieldCheck,
  UserRound,
  Users,
  Webhook,
} from 'lucide-react';
import {
  EMPTY_SETTINGS,
  PROVIDERS,
  setupChecklist,
  toSettingsForm,
  validateSettings,
  type EmailSettingsForm,
  type SettingsErrors,
  type SavedSecrets,
  type SecretField,
  type SettingsField,
} from '@/lib/email/settings';
import { SenderDomainCard } from '@/components/settings/SenderDomainCard';
import { SuppressionCard } from '@/components/settings/SuppressionCard';
import { WebhookSetup } from '@/components/settings/WebhookSetup';
import { LeadsWebhookCard } from '@/components/settings/LeadsWebhookCard';
import { formatSenderAddress } from '@/lib/email/render';
import { APP_NAME } from '@/lib/config/app';

interface SystemInfo {
  appUrl: string;
  scheduledJobsSecured: boolean;
  webhook: { token: string; urls: Record<string, string> } | null;
  leadsWebhook?: { token: string; url: string } | null;
}

type TabId = 'sending' | 'content' | 'deliverability' | 'system';

/** The page's sections. `fields` says which settings live on each, so errors can point to the right one. */
const TABS: Array<{ id: TabId; label: string; summary: string; icon: React.ReactNode; fields: SettingsField[] }> = [
  {
    id: 'sending',
    label: 'Sending',
    summary: 'How email leaves the app: your provider, who it comes from and how fast it goes out.',
    icon: <Server className="w-4 h-4" />,
    fields: [
      'provider',
      'sesAccessKeyId',
      'sesSecretAccessKey',
      'sesRegion',
      'sesConfigurationSet',
      'resendApiKey',
      'brevoApiKey',
      'fromName',
      'fromEmail',
      'replyTo',
      'sendBatchSize',
    ],
  },
  {
    id: 'content',
    label: 'Content & opt-in',
    summary: 'What is added to emails: the legal footer, tracking, and default double opt-in template.',
    icon: <Building2 className="w-4 h-4" />,
    fields: [
      'companyName',
      'companyAddress',
      'trackOpens',
      'trackClicks',
      'optInTemplateId',
      'optInSubject',
      'optInHeading',
      'optInMessage',
      'optInButtonText',
    ],
  },
  {
    id: 'deliverability',
    label: 'Deliverability',
    summary: 'What keeps you out of the spam folder: domain records, bounce handling and the suppression list.',
    icon: <Globe className="w-4 h-4" />,
    fields: ['resendWebhookSecret'],
  },
  {
    id: 'system',
    label: 'System & team',
    summary: 'Installation details and who has access.',
    icon: <ShieldCheck className="w-4 h-4" />,
    fields: [],
  },
];

const INPUT_CLASS =
  'w-full px-3.5 py-2.5 text-sm bg-stone-50 border rounded-xl text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-[#1A1A1A] focus:bg-white';

function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E9E4DD] ">
      <div className="flex items-start gap-3.5 mb-5">
        <div className="w-10 h-10 rounded-2xl bg-[#E9F4EC] border border-[#CFE5D5] flex items-center justify-center text-[#1F7A43] shrink-0">
          {icon}
        </div>
        <div>
          <h2 className="font-medium text-base text-stone-900">{title}</h2>
          <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Field({
  id,
  label,
  required,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-stone-700 mb-1.5">
        {label}
        {required ? (
          <span className="text-rose-600"> *</span>
        ) : (
          <span className="font-medium text-stone-400"> (optional)</span>
        )}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-stone-500 leading-relaxed">{hint}</p>
      ) : null}
    </div>
  );
}

const PANEL_CLASS = 'space-y-6 pt-0 text-base';

export default function SettingsPage() {
  const [form, setForm] = useState<EmailSettingsForm>(EMPTY_SETTINGS);
  const [saved, setSaved] = useState<EmailSettingsForm>(EMPTY_SETTINGS);
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [legacyProvider, setLegacyProvider] = useState<string | null>(null);
  // Keys already stored on the server. They are never sent to the browser, only how they end.
  const [savedSecrets, setSavedSecrets] = useState<SavedSecrets>({});
  const [tab, setTab] = useState<TabId>('sending');

  // The address remembers the section, so a link or a refresh lands on the same one.
  useEffect(() => {
    const fromHash = window.location.hash.replace('#', '');
    if (TABS.some((item) => item.id === fromHash)) setTab(fromHash as TabId);
  }, []);

  const summaryOf = (id: TabId) => TABS.find((item) => item.id === id)?.summary;

  const selectTab = (id: TabId) => {
    setTab(id);
    window.history.replaceState(null, '', `#${id}`);
  };

  /** A problem on a section that is not showing would be invisible, so go to it. */
  const showTabWithError = (problems: SettingsErrors) => {
    const current = TABS.find((item) => item.id === tab);
    if (current?.fields.some((field) => problems[field])) return;
    const target = TABS.find((item) => item.fields.some((field) => problems[field]));
    if (target) selectTab(target.id);
  };

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [revealed, setRevealed] = useState<Partial<Record<SettingsField, boolean>>>({});
  const [templates, setTemplates] = useState<any[]>([]);

  const [testEmail, setTestEmail] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [res, tRes] = await Promise.all([
          fetch('/api/settings/email'),
          fetch('/api/templates').catch(() => null),
        ]);
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Failed to load settings');
        const loaded = toSettingsForm(data.data);
        setForm(loaded);
        setSaved(loaded);
        setSystem(data.system ?? null);
        setSavedSecrets(data.savedSecrets ?? {});
        if (data.providerSupported === false) setLegacyProvider(data.data?.provider ?? null);

        if (tRes && tRes.ok) {
          const tData = await tRes.json().catch(() => null);
          if (tData?.success && tData.data) {
            setTemplates(tData.data);
          }
        }
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load settings');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const isDirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);
  const checklist = useMemo(() => setupChecklist(saved, savedSecrets), [saved, savedSecrets]);
  const footerPreview = formatSenderAddress(form.companyName, form.companyAddress);

  const update = <K extends SettingsField>(field: K, value: EmailSettingsForm[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSaveMessage(null);
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = toSettingsForm(form);
    const problems = validateSettings(clean, savedSecrets);
    setErrors(problems);
    if (Object.keys(problems).length > 0) {
      showTabWithError(problems);
      setSaveMessage({ ok: false, text: 'Fix the highlighted fields, then save again.' });
      return;
    }

    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await fetch('/api/settings/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clean),
      });
      const data = await res.json();
      if (!data.success) {
        if (data.fieldErrors) {
          setErrors(data.fieldErrors);
          showTabWithError(data.fieldErrors);
        }
        throw new Error(data.error || 'Failed to save settings');
      }
      const next = toSettingsForm(data.data);
      setForm(next);
      setSaved(next);
      setSavedSecrets(data.savedSecrets ?? {});
      setRevealed({});
      setLegacyProvider(null);
      setSaveMessage({ ok: true, text: 'Settings saved.' });
    } catch (err) {
      setSaveMessage({ ok: false, text: err instanceof Error ? err.message : 'Failed to save settings' });
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail.trim())) {
      setTestResult({ success: false, message: 'Enter a valid email address to send the test to.' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/settings/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toEmail: testEmail.trim() }),
      });
      const data = await res.json();
      setTestResult(
        data.success
          ? { success: true, message: data.message }
          : { success: false, message: data.error || 'Test delivery failed' },
      );
    } catch (err) {
      setTestResult({ success: false, message: err instanceof Error ? err.message : 'Test delivery failed' });
    } finally {
      setTesting(false);
    }
  };

  const textInput = (
    field: Exclude<SettingsField, 'provider' | 'trackOpens' | 'trackClicks' | 'sendBatchSize' | 'resendWebhookSecret'>,
    props: { placeholder?: string; type?: string; mono?: boolean; secret?: boolean } = {},
  ) => {
    const isRevealed = Boolean(revealed[field]);
    const savedHint = props.secret ? savedSecrets[field as SecretField] : undefined;
    const placeholder =
      savedHint !== undefined
        ? `Saved${savedHint ? `, ends in ${savedHint}` : ''}. Type a new one to replace it.`
        : props.placeholder;
    return (
      <div className="relative">
        <input
          id={`settings-${field}`}
          type={props.secret ? (isRevealed ? 'text' : 'password') : props.type || 'text'}
          autoComplete={props.secret ? 'new-password' : 'off'}
          placeholder={placeholder}
          value={form[field]}
          onChange={(e) => update(field, e.target.value)}
          aria-invalid={Boolean(errors[field])}
          className={`${INPUT_CLASS} ${props.mono ? 'font-mono text-xs' : ''} ${props.secret ? 'pr-10' : ''} ${
            errors[field] ? 'border-rose-300' : 'border-stone-200'
          }`}
        />
        {props.secret && (
          <button
            type="button"
            onClick={() => setRevealed((current) => ({ ...current, [field]: !isRevealed }))}
            aria-label={isRevealed ? 'Hide value' : 'Show value'}
            className="absolute inset-y-0 right-0 px-3 text-stone-400 hover:text-stone-700"
          >
            {isRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="p-16 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#1F7A43]" />
      </div>
    );
  }

  if (loadError) {
    return (
      <>
        <Header title="Settings" subtitle="Email delivery, sender identity, tracking and compliance" />
        <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8">
          <div className="p-4 rounded-2xl text-sm bg-rose-50 text-rose-800 border border-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Settings could not be loaded: {loadError}</span>
          </div>
        </div>
      </>
    );
  }

  const doneCount = checklist.filter((item) => item.done).length;

  return (
    <>
      <Header title="Settings" subtitle="Email delivery, sender identity, tracking and compliance" />

      <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
        {/* Setup status */}
        <section className="bg-white border border-[#E9E4DD]  p-5 sm:p-6 rounded-2xl">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-medium text-base text-stone-900">Setup status</h2>
              <p className="text-xs text-stone-500 mt-0.5">Based on your saved settings.</p>
            </div>
            <span className="text-xs font-medium px-3 py-1 rounded-full bg-[#1A1A1A] text-white shrink-0">
              {doneCount} of {checklist.length} done
            </span>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {checklist.map((item) => (
              <li
                key={item.key}
                className={`flex items-start gap-2.5 rounded-2xl border p-3.5 ${
                  item.done
                    ? 'bg-[#E9F4EC] border-[#CFE5D5]'
                    : item.required
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-[#F7F5F2] border-[#E9E4DD]'
                }`}
              >
                {item.done ? (
                  <CheckCircle2 className="w-[18px] h-[18px] text-[#1F7A43] shrink-0 mt-0.5" />
                ) : item.required ? (
                  <AlertTriangle className="w-[18px] h-[18px] text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-[18px] h-[18px] text-stone-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-stone-900 leading-snug">{item.label}</p>
                  <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                    {item.done ? item.detail : item.required ? 'Required to send email' : item.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {legacyProvider && (
          <div className="p-4 rounded-2xl text-sm bg-amber-50 text-amber-900 border border-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Email is currently sent through <strong>{legacyProvider}</strong>, which can no longer be edited here. It
              keeps working until you choose one of the providers below and save.
            </span>
          </div>
        )}

        <Tabs
          value={tab}
          onValueChange={(next) => {
            if (next) selectTab(next as TabId);
          }}
          className="flex flex-col gap-6"
        >
          <TabsList
            aria-label="Settings sections"
            className="flex gap-1 overflow-x-auto bg-white border border-[#E9E4DD] rounded-2xl p-1.5 "
          >
            {TABS.map((item) => {
              const hasError = item.fields.some((field) => errors[field]);
              return (
                <TabsTab
                  key={item.id}
                  value={item.id}
                  className="relative flex-1 min-w-max h-auto mb-0 border-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors text-stone-600 hover:bg-stone-100 data-[selected]:bg-[#1A1A1A] data-[selected]:text-white data-[selected]:hover:bg-[#1A1A1A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1F7A43]"
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {hasError && (
                    <>
                      <span className="w-2 h-2 rounded-full bg-rose-500" aria-hidden="true" />
                      <span className="sr-only">(needs attention)</span>
                    </>
                  )}
                </TabsTab>
              );
            })}
          </TabsList>

          <TabsPanel value="sending" className={PANEL_CLASS}>
            <p className="text-sm text-stone-500 px-1">{summaryOf('sending')}</p>
            <>
              <form onSubmit={handleSave} className="space-y-6" noValidate>
                {/* 1. Delivery provider */}
                <Section
                  icon={<Server className="w-5 h-5" />}
                  title="Delivery provider"
                  description="The service that sends your campaigns, sequences and automation emails."
                >
                  <RadioGroup
                    aria-label="Delivery provider"
                    value={form.provider}
                    onValueChange={(next) => {
                      if (next) update('provider', next as EmailSettingsForm['provider']);
                    }}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5"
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
                    <div className="space-y-4">
                      <p className="text-xs text-stone-500 leading-relaxed">
                        Use an IAM user that is allowed <span className="font-mono">ses:SendEmail</span>. The From
                        address or its domain must be a verified identity in the same region, and the account must be
                        out of the SES sandbox to send to unverified recipients.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field
                          id="settings-sesAccessKeyId"
                          label="Access key ID"
                          required
                          error={errors.sesAccessKeyId}
                        >
                          {textInput('sesAccessKeyId', { placeholder: 'AKIA...', mono: true })}
                        </Field>
                        <Field
                          id="settings-sesSecretAccessKey"
                          label="Secret access key"
                          required
                          error={errors.sesSecretAccessKey}
                        >
                          {textInput('sesSecretAccessKey', { mono: true, secret: true })}
                        </Field>
                        <Field id="settings-sesRegion" label="AWS region" required error={errors.sesRegion}>
                          {textInput('sesRegion', { placeholder: 'us-east-1', mono: true })}
                        </Field>
                        <Field
                          id="settings-sesConfigurationSet"
                          label="Configuration set"
                          hint="Only needed if you track SES events with one."
                          error={errors.sesConfigurationSet}
                        >
                          {textInput('sesConfigurationSet', { placeholder: 'my-configuration-set', mono: true })}
                        </Field>
                      </div>
                    </div>
                  )}

                  {form.provider === 'RESEND' && (
                    <Field id="settings-resendApiKey" label="Resend API key" required error={errors.resendApiKey}>
                      {textInput('resendApiKey', { placeholder: 're_...', mono: true, secret: true })}
                    </Field>
                  )}

                  {form.provider === 'BREVO' && (
                    <Field id="settings-brevoApiKey" label="Brevo API key (v3)" required error={errors.brevoApiKey}>
                      {textInput('brevoApiKey', { placeholder: 'xkeysib-...', mono: true, secret: true })}
                    </Field>
                  )}
                </Section>
                {/* 2. Sender identity */}
                <Section
                  icon={<UserRound className="w-5 h-5" />}
                  title="Sender identity"
                  description="Who your emails come from. A campaign can override the name and address for itself."
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field id="settings-fromName" label="From name" required error={errors.fromName}>
                      {textInput('fromName', { placeholder: APP_NAME })}
                    </Field>
                    <Field
                      id="settings-fromEmail"
                      label="From email"
                      required
                      hint="Must be on a domain verified with your provider."
                      error={errors.fromEmail}
                    >
                      {textInput('fromEmail', { type: 'email', placeholder: 'newsletter@yourdomain.com' })}
                    </Field>
                    <div className="sm:col-span-2">
                      <Field
                        id="settings-replyTo"
                        label="Reply-to address"
                        hint="Where replies go. Leave empty to receive them at the From email."
                        error={errors.replyTo}
                      >
                        {textInput('replyTo', { type: 'email', placeholder: 'support@yourdomain.com' })}
                      </Field>
                    </div>
                  </div>
                </Section>
                {/* 5. Sending speed */}
                <Section
                  icon={<Gauge className="w-5 h-5" />}
                  title="Sending speed"
                  description="Campaigns go out in batches, one batch a minute, so a big list never overloads the server or your provider."
                >
                  <div className="max-w-xs">
                    <Field
                      id="settings-sendBatchSize"
                      label="Emails per minute"
                      required
                      hint="40 suits most accounts. Use 8 on Cloudflare's free Workers plan; raise it on a paid plan if your provider allows."
                      error={errors.sendBatchSize}
                    >
                      <input
                        id="settings-sendBatchSize"
                        type="number"
                        min={1}
                        max={500}
                        value={form.sendBatchSize}
                        onChange={(e) => update('sendBatchSize', Number(e.target.value))}
                        className={`${INPUT_CLASS} ${errors.sendBatchSize ? 'border-rose-300' : 'border-stone-200'}`}
                      />
                    </Field>
                  </div>
                  <p className="mt-3 text-xs text-stone-500">
                    At this speed a list of 10,000 takes about{' '}
                    <strong className="text-stone-700">
                      {form.sendBatchSize > 0 ? Math.max(1, Math.round(10000 / form.sendBatchSize / 60)) : '…'} hour
                      {form.sendBatchSize > 0 && Math.round(10000 / form.sendBatchSize / 60) > 1 ? 's' : ''}
                    </strong>
                    .
                  </p>
                </Section>
              </form>
              {/* Test email */}
              <Section
                icon={<Send className="w-5 h-5" />}
                title="Send a test email"
                description="Sends one real message using your saved settings, to confirm the provider accepts them."
              >
                {isDirty && (
                  <p className="mb-3 text-xs text-amber-700 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Save your changes first. The test uses the saved settings, not what is on screen.
                  </p>
                )}
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="email"
                    aria-label="Test recipient email"
                    placeholder="you@example.com"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    className={`${INPUT_CLASS} border-stone-200 flex-1`}
                  />
                  <button
                    type="button"
                    onClick={handleSendTest}
                    disabled={testing}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-stone-800 bg-[#F7F5F2] hover:bg-white border border-[#E9E4DD] rounded-xl transition-colors disabled:opacity-50 shrink-0"
                  >
                    {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>Send test email</span>
                  </button>
                </div>

                {testResult && (
                  <div
                    role="status"
                    className={`mt-3 p-3.5 rounded-2xl text-xs flex items-start gap-2 ${
                      testResult.success
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                  >
                    {testResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span className="break-words min-w-0">{testResult.message}</span>
                  </div>
                )}
              </Section>
            </>
          </TabsPanel>

          <TabsPanel value="content" className={PANEL_CLASS}>
            <p className="text-sm text-stone-500 px-1">{summaryOf('content')}</p>
            <form onSubmit={handleSave} className="space-y-6" noValidate>
              {/* 3. Footer and compliance */}
              <Section
                icon={<Building2 className="w-5 h-5" />}
                title="Email footer and compliance"
                description="Anti-spam laws such as CAN-SPAM require a postal address in every marketing email. It is added below the unsubscribe link."
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field id="settings-companyName" label="Company name" error={errors.companyName}>
                    {textInput('companyName', { placeholder: APP_NAME })}
                  </Field>
                  <Field
                    id="settings-companyAddress"
                    label="Postal address"
                    hint="Street, city, postal code and country."
                    error={errors.companyAddress}
                  >
                    <textarea
                      id="settings-companyAddress"
                      rows={3}
                      value={form.companyAddress}
                      onChange={(e) => update('companyAddress', e.target.value)}
                      placeholder={'123 Example Street\nCity 000000, Country'}
                      className={`${INPUT_CLASS} resize-y ${errors.companyAddress ? 'border-rose-300' : 'border-stone-200'}`}
                    />
                  </Field>
                </div>

                <div className="mt-5 rounded-2xl border border-dashed border-stone-200 bg-stone-50/60 p-4 text-center">
                  <p className="text-[11px] font-medium  text-stone-400 mb-2">Footer preview</p>
                  <p className="text-xs text-stone-500">
                    You are receiving this email because you subscribed to our list.
                  </p>
                  <p className="text-xs text-stone-600 underline mt-1">Unsubscribe</p>
                  <p className={`text-xs mt-2 break-words ${footerPreview ? 'text-stone-500' : 'text-amber-700'}`}>
                    {footerPreview || 'No postal address yet'}
                  </p>
                </div>
              </Section>
              {/* 4. Tracking */}
              <Section
                icon={<MousePointerClick className="w-5 h-5" />}
                title="Tracking"
                description="Controls what is measured when subscribers receive your emails."
              >
                <div className="divide-y divide-stone-100">
                  {(
                    [
                      {
                        field: 'trackOpens',
                        title: 'Track email opens',
                        detail:
                          'Adds an invisible image to each email. Open rates, engagement stars and cold-subscriber pruning rely on it.',
                      },
                      {
                        field: 'trackClicks',
                        title: 'Track link clicks',
                        detail:
                          'Sends links through this app on the way to their destination, so you can see who clicked. Unsubscribe links are never rerouted.',
                      },
                    ] as const
                  ).map((toggle) => (
                    <label
                      key={toggle.field}
                      className="flex items-start justify-between gap-4 cursor-pointer py-4 first:pt-0 last:pb-0"
                    >
                      <span>
                        <span className="block text-sm font-medium text-stone-900">{toggle.title}</span>
                        <span className="block text-xs text-stone-500 mt-0.5 leading-relaxed">{toggle.detail}</span>
                      </span>
                      <Switch
                        checked={form[toggle.field]}
                        onCheckedChange={(next) => update(toggle.field, next)}
                        className="shrink-0 mt-0.5"
                      >
                        <SwitchThumb />
                      </Switch>
                    </label>
                  ))}
                </div>
              </Section>
              {/* 5. Default double opt-in email */}
              <Section
                icon={<MailCheck className="w-5 h-5" />}
                title="Default double opt-in email"
                description="The default confirmation email sent when someone signs up through a double opt-in form. Individual forms can override these settings."
              >
                <div className="space-y-4">
                  <Field
                    id="settings-optInTemplateId"
                    label="Pre-created email template (optional)"
                    hint="Choose a saved template from your library. The template's subject and layout will be used as the default."
                  >
                    <select
                      id="settings-optInTemplateId"
                      value={form.optInTemplateId}
                      onChange={(e) => {
                        const id = e.target.value;
                        update('optInTemplateId', id);
                        if (id) {
                          const selected = templates.find((t) => t.id === id);
                          if (selected && !form.optInSubject) {
                            update('optInSubject', selected.subject);
                          }
                        }
                      }}
                      className={`${INPUT_CLASS} border-stone-200 bg-white`}
                    >
                      <option value="">-- Use default confirmation layout --</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.category || 'marketing'})
                        </option>
                      ))}
                    </select>
                  </Field>

                  <Field
                    id="settings-optInSubject"
                    label="Confirmation email subject"
                    hint="Available variables: {{senderName}}, {{firstName}}"
                    error={errors.optInSubject}
                  >
                    {textInput('optInSubject', { placeholder: 'Please confirm your subscription to {{senderName}}' })}
                  </Field>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field
                      id="settings-optInHeading"
                      label="Email heading"
                      error={errors.optInHeading}
                    >
                      {textInput('optInHeading', { placeholder: 'Confirm your subscription' })}
                    </Field>

                    <Field
                      id="settings-optInButtonText"
                      label="Confirmation button text"
                      error={errors.optInButtonText}
                    >
                      {textInput('optInButtonText', { placeholder: 'Yes, subscribe me' })}
                    </Field>
                  </div>

                  <Field
                    id="settings-optInMessage"
                    label="Custom message / instructions"
                    hint="Leave blank to use the standard confirmation text. Variables: {{senderName}}, {{firstName}}"
                    error={errors.optInMessage}
                  >
                    <textarea
                      id="settings-optInMessage"
                      rows={3}
                      value={form.optInMessage}
                      onChange={(e) => update('optInMessage', e.target.value)}
                      placeholder={'Please confirm that you want to receive emails from {{senderName}}.'}
                      className={`${INPUT_CLASS} resize-y ${errors.optInMessage ? 'border-rose-300' : 'border-stone-200'}`}
                    />
                  </Field>
                </div>
              </Section>
            </form>
          </TabsPanel>

          <TabsPanel value="deliverability" className={PANEL_CLASS}>
            <p className="text-sm text-stone-500 px-1">{summaryOf('deliverability')}</p>
            <>
              {/* Sender domain */}
              <Section
                icon={<Globe className="w-5 h-5" />}
                title="Sender domain"
                description="Checks the SPF, DKIM and DMARC records for the domain in your saved From email. Mailbox providers use them to decide whether your mail is genuine."
              >
                <SenderDomainCard />
              </Section>
              {/* Bounces and complaints */}
              {system?.webhook && system.webhook.urls[saved.provider] && (
                <Section
                  icon={<AlertTriangle className="w-5 h-5" />}
                  title="Bounces and spam complaints"
                  description="Connect a webhook from your email provider, so bounced addresses and spam complaints are removed from your list automatically."
                >
                  <WebhookSetup
                    provider={saved.provider}
                    url={system.webhook.urls[saved.provider]}
                    token={system.webhook.token}
                    signingSecret={{
                      value: form.resendWebhookSecret,
                      savedHint: savedSecrets.resendWebhookSecret,
                      error: errors.resendWebhookSecret,
                      onChange: (value) => update('resendWebhookSecret', value),
                    }}
                    onSubmit={handleSave}
                  />
                </Section>
              )}
              {/* Suppression list */}
              <Section
                icon={<Ban className="w-5 h-5" />}
                title="Suppression list"
                description="Addresses that are never emailed and never re-added by an import: people who bounced, complained, or unsubscribed and were later deleted."
              >
                <SuppressionCard />
              </Section>
            </>
          </TabsPanel>

          <TabsPanel value="system" className={PANEL_CLASS}>
            <p className="text-sm text-stone-500 px-1">{summaryOf('system')}</p>
            <>
              {/* Inbound Leads Webhook */}
              {system?.leadsWebhook && (
                <Section
                  icon={<Webhook className="w-5 h-5" />}
                  title="Inbound Leads Webhook (Zapier, Pabbly, Make)"
                  description="Add subscribers automatically from any external platform or automation tool. New leads trigger your active welcome workflows and tags."
                >
                  <LeadsWebhookCard url={system.leadsWebhook.url} />
                </Section>
              )}
              {/* System */}
              {system && (
                <Section
                  icon={<ShieldCheck className="w-5 h-5" />}
                  title="System"
                  description="Set when the app is deployed. Shown here for reference; they cannot be changed from this page."
                >
                  <dl className="divide-y divide-stone-100 text-sm">
                    <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <dt className="text-xs font-medium text-stone-700">App address</dt>
                      <dd className="font-mono text-xs text-stone-600 break-all">{system.appUrl}</dd>
                    </div>
                    <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <dt className="text-xs font-medium text-stone-700">Unsubscribe page</dt>
                      <dd className="font-mono text-xs text-stone-600 break-all">{system.appUrl}/unsubscribe</dd>
                    </div>
                    <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <dt className="text-xs font-medium text-stone-700">Scheduler trigger</dt>
                      <dd
                        className={`text-xs font-semibold flex items-center gap-1.5 ${
                          system.scheduledJobsSecured ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {system.scheduledJobsSecured ? (
                          <>
                            <CheckCircle2 className="w-4 h-4" /> Secured with CRON_SECRET
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-4 h-4 shrink-0" /> CRON_SECRET is not set, so the /api/cron/tick
                            trigger is off
                          </>
                        )}
                      </dd>
                    </div>
                  </dl>
                </Section>
              )}
              {/* Team */}
              <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E9E4DD]  flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#E9F4EC] border border-[#CFE5D5] flex items-center justify-center text-[#1F7A43] shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-medium text-base text-stone-900">Team and access</h2>
                    <p className="text-xs text-stone-500 mt-0.5">Invite team members and set what each role can do.</p>
                  </div>
                </div>
                <Link
                  href="/team"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F7F5F2] hover:bg-white border border-[#E9E4DD] text-sm font-medium text-stone-800 transition-colors shrink-0 group"
                >
                  <span>Manage team</span>
                  <ArrowRight className="w-4 h-4 text-stone-500 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              </section>
            </>
          </TabsPanel>
        </Tabs>

        {(isDirty || saveMessage || tab === 'sending' || tab === 'content') && (
          <>
            {/* Save bar: always within reach while there is something to save */}
            <div className="sticky bottom-4 z-20 bg-white/95 backdrop-blur border border-[#E9E4DD] rounded-2xl shadow-lg px-4 py-3 flex items-center justify-between gap-3">
              <p
                role="status"
                className={`text-xs font-medium flex items-center gap-1.5 min-w-0 ${
                  saveMessage ? (saveMessage.ok ? 'text-emerald-700' : 'text-rose-700') : 'text-stone-500'
                }`}
              >
                {saveMessage ? (
                  <>
                    {saveMessage.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span className="truncate">{saveMessage.text}</span>
                  </>
                ) : isDirty ? (
                  'You have unsaved changes.'
                ) : (
                  'All changes saved.'
                )}
              </p>
              <button
                type="button"
                onClick={() => handleSave()}
                disabled={saving || !isDirty}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-[#1A1A1A] hover:bg-black rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save settings</span>
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
