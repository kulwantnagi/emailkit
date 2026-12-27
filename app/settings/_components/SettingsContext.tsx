'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Save } from 'lucide-react';
import {
  EMPTY_SETTINGS,
  setupChecklist,
  toSettingsForm,
  validateSettings,
  type EmailSettingsForm,
  type SavedSecrets,
  type SecretField,
  type SettingsErrors,
  type SettingsField,
} from '@/lib/email/settings';
import { INPUT_CLASS } from './ui';
import { SETTINGS_PAGES, pagesWithProblems, settingsHref, type SettingsPage } from './pages';

export interface SystemInfo {
  appUrl: string;
  scheduledJobsSecured: boolean;
  webhook: { token: string; urls: Record<string, string> } | null;
  leadsWebhook?: { token: string; url: string } | null;
}

interface SaveMessage {
  ok: boolean;
  text: string;
  /** Other subpages with problems, linked from the message. */
  pages?: SettingsPage[];
}

interface SettingsState {
  form: EmailSettingsForm;
  saved: EmailSettingsForm;
  savedSecrets: SavedSecrets;
  errors: SettingsErrors;
  system: SystemInfo | null;
  legacyProvider: string | null;
  templates: Array<{ id: string; name: string; subject: string; category?: string }>;
  isDirty: boolean;
  saving: boolean;
  saveMessage: SaveMessage | null;
  checklist: ReturnType<typeof setupChecklist>;
  update: <K extends SettingsField>(field: K, value: EmailSettingsForm[K]) => void;
  save: (e?: React.FormEvent) => Promise<void>;
  /** Which subpages hold a field with an error. */
  pagesWithErrors: SettingsPage[];
}

const SettingsContext = createContext<SettingsState | null>(null);

export function useSettings(): SettingsState {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings must be used inside the settings layout.');
  return value;
}

function pagesFor(problems: SettingsErrors, provider: string): SettingsPage[] {
  return pagesWithProblems(SETTINGS_PAGES, problems, provider);
}

/** Loaded once for every settings subpage, so unsaved edits survive moving between them. */
export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [form, setForm] = useState<EmailSettingsForm>(EMPTY_SETTINGS);
  const [saved, setSaved] = useState<EmailSettingsForm>(EMPTY_SETTINGS);
  const [savedSecrets, setSavedSecrets] = useState<SavedSecrets>({});
  const [system, setSystem] = useState<SystemInfo | null>(null);
  const [legacyProvider, setLegacyProvider] = useState<string | null>(null);
  const [templates, setTemplates] = useState<SettingsState['templates']>([]);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<SaveMessage | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [res, tRes] = await Promise.all([fetch('/api/settings/email'), fetch('/api/templates').catch(() => null)]);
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
          if (tData?.success && tData.data) setTemplates(tData.data);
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

  // Leaving the browser tab with unsaved edits asks first.
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const update: SettingsState['update'] = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSaveMessage(null);
  };

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = toSettingsForm(form);
    const problems = validateSettings(clean, savedSecrets);
    setErrors(problems);
    if (Object.keys(problems).length > 0) {
      setSaveMessage({ ok: false, text: 'Fix the highlighted fields, then save again.', pages: pagesFor(problems, clean.provider) });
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
          setSaveMessage({ ok: false, text: data.error || 'Failed to save settings', pages: pagesFor(data.fieldErrors, form.provider) });
          return;
        }
        throw new Error(data.error || 'Failed to save settings');
      }
      const next = toSettingsForm(data.data);
      setForm(next);
      setSaved(next);
      setSavedSecrets(data.savedSecrets ?? {});
      setLegacyProvider(null);
      setSaveMessage({ ok: true, text: 'Settings saved.' });
    } catch (err) {
      setSaveMessage({ ok: false, text: err instanceof Error ? err.message : 'Failed to save settings' });
    } finally {
      setSaving(false);
    }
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
      <div className="p-4 rounded-2xl text-sm bg-rose-50 text-rose-800 border border-rose-200 flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>Settings could not be loaded: {loadError}</span>
      </div>
    );
  }

  return (
    <SettingsContext.Provider
      value={{
        form,
        saved,
        savedSecrets,
        errors,
        system,
        legacyProvider,
        templates,
        isDirty,
        saving,
        saveMessage,
        checklist,
        update,
        save,
        pagesWithErrors: pagesFor(errors, form.provider),
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

type TextField = Exclude<SettingsField, 'provider' | 'trackOpens' | 'trackClicks' | 'sendBatchSize' | 'resendWebhookSecret' | 'cleanupEnabled' | 'cleanupIssues' | 'cleanupDays'>;

/** A text input bound to one setting. Secrets show only how the saved value ends. */
export function SettingsInput({
  field,
  placeholder,
  type,
  mono,
  secret,
}: {
  field: TextField;
  placeholder?: string;
  type?: string;
  mono?: boolean;
  secret?: boolean;
}) {
  const { form, errors, savedSecrets, update } = useSettings();
  const [revealed, setRevealed] = useState(false);
  const savedHint = secret ? savedSecrets[field as SecretField] : undefined;
  const shownPlaceholder =
    savedHint !== undefined ? `Saved${savedHint ? `, ends in ${savedHint}` : ''}. Type a new one to replace it.` : placeholder;
  return (
    <div className="relative">
      <input
        id={`settings-${field}`}
        type={secret ? (revealed ? 'text' : 'password') : type || 'text'}
        autoComplete={secret ? 'new-password' : 'off'}
        placeholder={shownPlaceholder}
        value={form[field]}
        onChange={(e) => update(field, e.target.value)}
        aria-invalid={Boolean(errors[field])}
        className={`${INPUT_CLASS} ${mono ? 'font-mono text-xs' : ''} ${secret ? 'pr-10' : ''} ${
          errors[field] ? 'border-rose-300' : 'border-stone-200'
        }`}
      />
      {secret && (
        <button
          type="button"
          onClick={() => setRevealed((current) => !current)}
          aria-label={revealed ? 'Hide value' : 'Show value'}
          className="absolute inset-y-0 right-0 px-3 text-stone-400 hover:text-stone-700"
        >
          {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      )}
    </div>
  );
}

/**
 * Save bar for the settings form. Pages that edit settings always show it; others show it only
 * while edits made elsewhere are unsaved, so they can still be saved from here.
 */
export function SaveBar({ always = false }: { always?: boolean }) {
  const { isDirty, saving, saveMessage, save } = useSettings();
  if (!always && !isDirty && !saveMessage) return null;
  return (
    <div className="sticky bottom-4 z-20 bg-white/95 backdrop-blur border border-[#E9E4DD] rounded-2xl shadow-lg px-4 py-3 flex items-center justify-between gap-3">
      <div
        role="status"
        className={`text-xs font-medium flex items-center gap-1.5 min-w-0 ${
          saveMessage ? (saveMessage.ok ? 'text-emerald-700' : 'text-rose-700') : 'text-stone-500'
        }`}
      >
        {saveMessage ? (
          <>
            {saveMessage.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span className="min-w-0">
              {saveMessage.text}
              {saveMessage.pages && saveMessage.pages.length > 0 && (
                <>
                  {' '}See{' '}
                  {saveMessage.pages.map((page, i) => (
                    <React.Fragment key={page.slug}>
                      {i > 0 && ', '}
                      <Link href={settingsHref(page.slug)} className="underline underline-offset-2">
                        {page.label}
                      </Link>
                    </React.Fragment>
                  ))}
                  .
                </>
              )}
            </span>
          </>
        ) : isDirty ? (
          'You have unsaved changes.'
        ) : (
          'All changes saved.'
        )}
      </div>
      <button
        type="button"
        onClick={() => save()}
        disabled={saving || !isDirty}
        className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-[#1A1A1A] hover:bg-black rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        <span>Save</span>
      </button>
    </div>
  );
}
