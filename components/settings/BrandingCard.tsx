'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { publishBrand } from '@/components/brand/useBrand';

interface BrandData {
  logoUrl: string | null;
  faviconUrl: string | null;
  logoInEmails: boolean;
  logoWidth: number;
}

interface Limits {
  logo: { types: string; maxKb: number };
  favicon: { types: string; maxKb: number };
  logoWidth: { min: number; max: number; default: number };
}

type Kind = 'logo' | 'favicon';

const BUTTON =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-50 disabled:cursor-not-allowed';

/**
 * Logo and favicon uploads. Each change is saved straight away, apart from the rest of the
 * settings form: the logo heads every email, the favicon shows in browser tabs.
 */
export function BrandingCard() {
  const [brand, setBrand] = useState<BrandData | null>(null);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [busy, setBusy] = useState<Kind | 'options' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [width, setWidth] = useState(160);
  const [toRemove, setToRemove] = useState<Kind | null>(null);
  const inputs = { logo: useRef<HTMLInputElement>(null), favicon: useRef<HTMLInputElement>(null) };

  const apply = (data: any) => {
    if (!data?.success) throw new Error(data?.error || 'Something went wrong. Please try again.');
    setBrand(data.data);
    publishBrand(data.data);
    setLimits(data.limits);
    setWidth(data.data.logoWidth);
  };

  useEffect(() => {
    fetch('/api/settings/brand')
      .then((res) => res.json())
      .then(apply)
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load the brand settings.'));
  }, []);

  const run = async (what: Kind | 'options', request: () => Promise<Response>) => {
    setBusy(what);
    setError(null);
    try {
      apply(await (await request()).json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const upload = (kind: Kind, file: File | undefined) => {
    if (!file) return;
    const body = new FormData();
    body.set('kind', kind);
    body.set('file', file);
    run(kind, () => fetch('/api/settings/brand', { method: 'POST', body }));
  };

  const saveOptions = (options: Partial<Pick<BrandData, 'logoInEmails' | 'logoWidth'>>) =>
    run('options', () =>
      fetch('/api/settings/brand', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
      })
    );

  if (!brand || !limits) {
    return error ? (
      <p className="text-sm text-rose-700">{error}</p>
    ) : (
      <div className="flex items-center gap-2 text-sm text-stone-500">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading…
      </div>
    );
  }

  const slot = (kind: Kind, title: string, hint: string, url: string | null, previewClass: string) => (
    <div className="flex items-start gap-4">
      <div
        className={`shrink-0 rounded-xl border border-dashed border-stone-200 bg-stone-50 flex items-center justify-center overflow-hidden ${previewClass}`}
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`Current ${kind}`} className="max-w-full max-h-full object-contain" />
        ) : (
          <ImageIcon className="w-5 h-5 text-stone-300" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-stone-900">{title}</p>
        <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{hint}</p>
        <div className="flex flex-wrap gap-2 mt-3">
          <input
            ref={inputs[kind]}
            type="file"
            accept={kind === 'logo' ? 'image/png,image/jpeg,image/gif' : 'image/png,image/x-icon,image/vnd.microsoft.icon,image/gif,image/jpeg,image/webp,.ico'}
            className="hidden"
            onChange={(e) => {
              upload(kind, e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => inputs[kind].current?.click()}>
            {busy === kind ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {url ? 'Replace' : 'Upload'}
          </button>
          {url && (
            <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => setToRemove(kind)}>
              <Trash2 className="w-4 h-4" /> Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {slot(
        'logo',
        'Logo',
        `Shown at the top of every email. ${limits.logo.types}, up to ${limits.logo.maxKb} KB. A wide image with a transparent or white background works best.`,
        brand.logoUrl,
        'w-28 h-16 p-2'
      )}

      {brand.logoUrl && (
        <div className="rounded-2xl border border-stone-100 bg-stone-50/60 p-4 space-y-4">
          <label className="flex items-start justify-between gap-4 cursor-pointer">
            <span>
              <span className="block text-sm font-medium text-stone-900">Show the logo at the top of emails</span>
              <span className="block text-xs text-stone-500 mt-0.5 leading-relaxed">
                Campaigns, sequences, automations, the double opt-in email and test emails. Turn it off if your
                templates already include a logo.
              </span>
            </span>
            <Switch
              checked={brand.logoInEmails}
              disabled={busy !== null}
              onCheckedChange={(next) => saveOptions({ logoInEmails: next })}
              className="shrink-0 mt-0.5"
            >
              <SwitchThumb />
            </Switch>
          </label>

          {brand.logoInEmails && (
            <div>
              <label htmlFor="brand-logo-width" className="block text-sm font-medium text-stone-900">
                Logo width in emails: {width}px
              </label>
              <input
                id="brand-logo-width"
                type="range"
                min={limits.logoWidth.min}
                max={limits.logoWidth.max}
                step={10}
                value={width}
                disabled={busy !== null}
                onChange={(e) => setWidth(Number(e.target.value))}
                onPointerUp={() => width !== brand.logoWidth && saveOptions({ logoWidth: width })}
                onKeyUp={() => width !== brand.logoWidth && saveOptions({ logoWidth: width })}
                className="w-full mt-2 accent-[#1F7A43]"
              />
              <div className="mt-3 rounded-xl border border-stone-200 bg-white py-5 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={brand.logoUrl} alt="Email header preview" style={{ width, maxWidth: '100%' }} className="inline-block h-auto" />
                <p className="text-[11px] text-stone-400 mt-3">Email header preview</p>
              </div>
            </div>
          )}
        </div>
      )}

      {slot(
        'favicon',
        'Favicon',
        `The small icon in browser tabs, for this app and its forms and pages. ${limits.favicon.types}, up to ${limits.favicon.maxKb} KB. Use a square image, at least 48 × 48 px.`,
        brand.faviconUrl,
        'w-16 h-16 p-3'
      )}

      {error && <p className="text-sm text-rose-700">{error}</p>}

      <ConfirmDialog
        isOpen={toRemove !== null}
        title={toRemove === 'logo' ? 'Remove the logo?' : 'Remove the favicon?'}
        description={
          toRemove === 'logo'
            ? 'Emails will no longer show a logo at the top. Emails already sent will show a broken image.'
            : 'Browser tabs will show the default icon again.'
        }
        confirmLabel="Remove"
        onClose={() => setToRemove(null)}
        onConfirm={async () => {
          const kind = toRemove;
          setToRemove(null);
          if (kind) await run(kind, () => fetch(`/api/settings/brand?kind=${kind}`, { method: 'DELETE' }));
        }}
      />
    </div>
  );
}
