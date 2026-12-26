'use client';

import React, { useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import {
  IMPORT_FIELDS,
  autoMap,
  customKeyFor,
  detectProvider,
  mapRow,
  summarise,
  tagColorFor,
  type ColumnMapping,
  type ImportField,
  type ImportRecord,
  type Provider,
} from '@/lib/contacts/import-mapping';

interface ImportWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
  existingTags: Array<{ id: string; name: string; color: string }>;
}

type Step = 'upload' | 'map' | 'review' | 'importing' | 'done';

interface Totals {
  created: number;
  updated: number;
  unchanged: number;
  unsubscribed: number;
  bounced: number;
  invalidAddresses: number;
  rejected: number;
  tagsCreated: string[];
  leftOut: Record<string, number>;
}

const BATCH_SIZE = 200;
const EMPTY_TOTALS: Totals = {
  created: 0, updated: 0, unchanged: 0, unsubscribed: 0, bounced: 0, invalidAddresses: 0, rejected: 0, tagsCreated: [], leftOut: {},
};

const LEFT_OUT_REASONS: Record<string, string> = {
  syntax: 'not a valid address',
  typo: 'mistyped domain',
  trap: 'spam trap',
  no_mx: 'domain cannot receive email',
  verifier: 'failed your file’s validation',
  role: 'role address like info@',
  disposable: 'throwaway address',
};

const addCounts = (a: Record<string, number>, b: Record<string, number> = {}) => {
  const sum = { ...a };
  for (const [key, n] of Object.entries(b)) sum[key] = (sum[key] ?? 0) + n;
  return sum;
};

const GROUPS = [...new Set(IMPORT_FIELDS.map((f) => f.group))];
const STEPS: Array<{ key: Step; label: string }> = [
  { key: 'upload', label: 'Upload' },
  { key: 'map', label: 'Map columns' },
  { key: 'review', label: 'Review' },
  { key: 'done', label: 'Import' },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ImportWizard({ isOpen, onClose, onImported, existingTags }: ImportWizardProps) {
  const [step, setStep] = useState<Step>('upload');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [provider, setProvider] = useState<Provider>({ id: 'generic', label: 'CSV' });
  const [mapping, setMapping] = useState<ColumnMapping[]>([]);
  const [sourceName, setSourceName] = useState('');
  const [extraTag, setExtraTag] = useState('');
  const [updateExisting, setUpdateExisting] = useState(true);
  const [includeRisky, setIncludeRisky] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const [progress, setProgress] = useState(0);
  const [totals, setTotals] = useState<Totals>(EMPTY_TOTALS);
  const [importError, setImportError] = useState<string | null>(null);
  const [nextBatch, setNextBatch] = useState(0);
  const cancelled = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const reset = () => {
    setStep('upload');
    setFileName('');
    setRows([]);
    setHeaders([]);
    setMapping([]);
    setSourceName('');
    setExtraTag('');
    setUpdateExisting(true);
    setIncludeRisky(false);
    setParseError(null);
    setProgress(0);
    setTotals(EMPTY_TOTALS);
    setImportError(null);
    setNextBatch(0);
  };

  const close = () => {
    if (step === 'importing') return;
    reset();
    onClose();
  };

  const handleFile = (file: File) => {
    setParseError(null);
    if (!/\.(csv|txt)$/i.test(file.name)) {
      setParseError('Choose a .csv file. Export your list from your old platform as CSV first.');
      return;
    }
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.replace(/^﻿/, '').trim(),
      complete: (result) => {
        const cols = (result.meta.fields || []).filter(Boolean);
        if (cols.length === 0 || result.data.length === 0) {
          setParseError('This file has no rows. Check that the first line holds the column names.');
          return;
        }
        const detected = detectProvider(cols);
        setFileName(file.name);
        setRows(result.data);
        setHeaders(cols);
        setProvider(detected);
        setMapping(autoMap(cols));
        setSourceName(detected.id === 'generic' ? 'CSV import' : `${detected.label} import`);
        setExtraTag(detected.id === 'generic' ? '' : `imported-from-${detected.id}`);
        setStep('map');
      },
      error: () => setParseError('This file could not be read as CSV.'),
    });
  };

  const samples = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const h of headers) {
      const vals: string[] = [];
      for (const r of rows) {
        const v = (r[h] || '').trim();
        if (v && !vals.includes(v)) vals.push(v);
        if (vals.length === 2) break;
      }
      out[h] = vals;
    }
    return out;
  }, [headers, rows]);

  const fieldCounts = useMemo(() => {
    const counts = new Map<ImportField, number>();
    for (const m of mapping) counts.set(m.field, (counts.get(m.field) || 0) + 1);
    return counts;
  }, [mapping]);
  const emailMapped = fieldCounts.get('email') === 1;
  const duplicateFields = [...fieldCounts.entries()]
    .filter(([f, n]) => n > 1 && f !== 'custom' && f !== 'skip')
    .map(([f]) => IMPORT_FIELDS.find((x) => x.key === f)?.label || f);

  const mapped = useMemo(() => {
    if (step !== 'review' && step !== 'importing' && step !== 'done') return null;
    const now = new Date();
    return rows.map((row) => mapRow(row, mapping, { defaultSource: sourceName, now }));
  }, [step, rows, mapping, sourceName]);

  const summary = useMemo(() => (mapped ? summarise(mapped) : null), [mapped]);
  const records = useMemo(
    () => (mapped ? mapped.filter((m): m is { ok: true; record: ImportRecord } => m.ok).map((m) => m.record) : []),
    [mapped]
  );
  const existingTagNames = useMemo(() => new Set(existingTags.map((t) => t.name)), [existingTags]);

  const setField = (header: string, field: ImportField) => {
    setMapping((prev) =>
      prev.map((m) => (m.header === header ? { header, field, ...(field === 'custom' ? { customKey: m.customKey || customKeyFor(header) } : {}) } : m))
    );
  };

  const runImport = async (startAt: number) => {
    setStep('importing');
    setImportError(null);
    cancelled.current = false;
    const batches = Math.ceil(records.length / BATCH_SIZE);
    const extraTags = extraTag.trim() ? [extraTag.trim()] : [];

    for (let b = startAt; b < batches; b++) {
      if (cancelled.current) break;
      const batch = records.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
      let lastError = '';
      let ok = false;
      for (let attempt = 0; attempt < 3 && !ok; attempt++) {
        if (attempt > 0) await sleep(1000 * attempt);
        try {
          const res = await fetch('/api/contacts/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ records: batch, extraTags, updateExisting, includeRisky }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) {
            lastError = data.error || `The server answered ${res.status}.`;
            if (res.status >= 400 && res.status < 500 && res.status !== 429) break;
            continue;
          }
          ok = true;
          setTotals((t) => ({
            created: t.created + data.created,
            updated: t.updated + data.updated,
            unchanged: t.unchanged + data.unchanged,
            unsubscribed: t.unsubscribed + data.unsubscribed,
            bounced: t.bounced + data.bounced,
            invalidAddresses: t.invalidAddresses + data.invalidAddresses,
            rejected: t.rejected + data.rejected,
            tagsCreated: [...new Set([...t.tagsCreated, ...(data.tagsCreated || [])])],
            leftOut: addCounts(t.leftOut, data.leftOut),
          }));
        } catch {
          lastError = 'The connection dropped.';
        }
      }
      if (!ok) {
        setNextBatch(b);
        setImportError(`Batch ${b + 1} of ${batches} failed: ${lastError} Contacts before it are saved. You can resume from here.`);
        setStep('review');
        onImported();
        return;
      }
      setProgress(Math.min(records.length, (b + 1) * BATCH_SIZE));
    }
    setStep('done');
    onImported();
  };

  const stepIndex = STEPS.findIndex((s) => s.key === (step === 'importing' ? 'done' : step));

  return (
    <Modal
      open={isOpen}
      onClose={close}
      dismissible={step !== 'importing'}
      size="2xl"
      icon={<Upload />}
      title="Import subscribers"
      description={
        fileName
          ? `${fileName} · ${rows.length.toLocaleString()} rows · ${provider.label} export`
          : 'From Encharge, Mailchimp, Kit, Brevo or any CSV'
      }
    >
        {/* Steps */}
        <ol className="flex items-center gap-2 px-6 py-3 border-b border-[#E9E4DD] bg-[#F7F5F2] text-[11px] font-semibold">
          {STEPS.map((s, i) => (
            <li key={s.key} className="flex items-center gap-2">
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${
                  i < stepIndex ? 'bg-[#1A1A1A] text-white' : i === stepIndex ? 'bg-[#1A1A1A] text-white' : 'bg-white border border-[#E9E4DD] text-stone-400'
                }`}
              >
                {i < stepIndex ? '✓' : i + 1}
              </span>
              <span className={i === stepIndex ? 'text-stone-900' : 'text-stone-400'}>{s.label}</span>
              {i < STEPS.length - 1 && <span className="w-6 h-px bg-[#E9E4DD]" />}
            </li>
          ))}
        </ol>

        <ModalBody>
          {/* 1. Upload */}
          {step === 'upload' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleFile(f);
                }}
                className={`w-full rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors ${
                  dragging ? 'border-[#1A1A1A] bg-[#E9F4EC]' : 'border-[#E9E4DD] bg-[#F7F5F2] hover:border-stone-300'
                }`}
              >
                <FileSpreadsheet className="w-9 h-9 mx-auto text-stone-400" />
                <p className="mt-3 text-sm font-medium text-stone-800">Drop your CSV here, or click to choose a file</p>
                <p className="mt-1 text-xs text-stone-500">
                  Columns are matched automatically. You can check every one before anything is saved.
                </p>
              </button>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = '';
                }}
              />
              {parseError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{parseError}</div>
              )}
              <ul className="grid sm:grid-cols-3 gap-3 text-[11px] text-stone-600">
                <li className="p-3 rounded-xl border border-[#E9E4DD]">
                  <b className="block text-stone-800 mb-0.5">Tags and fields kept</b>
                  Tags, sign-up dates, last activity, location, timezone and source come across.
                </li>
                <li className="p-3 rounded-xl border border-[#E9E4DD]">
                  <b className="block text-stone-800 mb-0.5">Opt-outs respected</b>
                  People who unsubscribed stay unsubscribed and are added to the suppression list.
                </li>
                <li className="p-3 rounded-xl border border-[#E9E4DD]">
                  <b className="block text-stone-800 mb-0.5">No surprise emails</b>
                  Imports never trigger automations or welcome emails.
                </li>
              </ul>
            </div>
          )}

          {/* 2. Map */}
          {step === 'map' && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-[11px] font-medium  text-stone-600 mb-1">Source name</span>
                  <input
                    value={sourceName}
                    onChange={(e) => setSourceName(e.target.value)}
                    maxLength={80}
                    className="w-full px-3 py-2 rounded-xl border border-[#E9E4DD] text-xs"
                  />
                  <span className="block text-[11px] text-stone-400 mt-1">Saved on contacts whose row has no source of its own.</span>
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium  text-stone-600 mb-1">Tag everyone in this import (optional)</span>
                  <input
                    value={extraTag}
                    onChange={(e) => setExtraTag(e.target.value)}
                    maxLength={64}
                    placeholder="e.g. imported-from-mailchimp"
                    list="import-existing-tags"
                    className="w-full px-3 py-2 rounded-xl border border-[#E9E4DD] text-xs"
                  />
                  <datalist id="import-existing-tags">
                    {existingTags.map((t) => (
                      <option key={t.id} value={t.name} />
                    ))}
                  </datalist>
                </label>
              </div>

              <label className="flex items-start gap-2 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                  className="mt-0.5 rounded border-stone-300"
                />
                <span>
                  <b>Update subscribers who are already in the list.</b> Empty cells never erase what we have, and an import never
                  re-subscribes someone who unsubscribed.
                </span>
              </label>

              <div className="rounded-2xl border border-[#E9E4DD] overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#F7F5F2] text-[10px]  text-stone-500">
                    <tr>
                      <th className="text-left font-medium px-3 py-2">Column in file</th>
                      <th className="text-left font-medium px-3 py-2">Example values</th>
                      <th className="text-left font-medium px-3 py-2 w-64">Import as</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9E4DD]">
                    {mapping.map((m) => {
                      const info = IMPORT_FIELDS.find((f) => f.key === m.field);
                      return (
                        <tr key={m.header} className={m.field === 'skip' ? 'bg-stone-50/60 text-stone-400' : ''}>
                          <td className="px-3 py-2 font-semibold text-stone-800 align-top">{m.header}</td>
                          <td className="px-3 py-2 align-top">
                            {samples[m.header]?.length ? (
                              samples[m.header].map((v) => (
                                <span key={v} className="block truncate max-w-[260px] text-stone-500" title={v}>
                                  {v}
                                </span>
                              ))
                            ) : (
                              <span className="italic text-stone-300">empty</span>
                            )}
                          </td>
                          <td className="px-3 py-2 align-top">
                            <select
                              value={m.field}
                              onChange={(e) => setField(m.header, e.target.value as ImportField)}
                              aria-label={`Import ${m.header} as`}
                              className="w-full px-2 py-1.5 rounded-lg border border-[#E9E4DD] bg-white text-xs text-stone-800"
                            >
                              {GROUPS.map((g) => (
                                <optgroup key={g} label={g}>
                                  {IMPORT_FIELDS.filter((f) => f.group === g).map((f) => (
                                    <option key={f.key} value={f.key}>
                                      {f.label}
                                    </option>
                                  ))}
                                </optgroup>
                              ))}
                            </select>
                            {m.field === 'custom' && (
                              <input
                                value={m.customKey || ''}
                                onChange={(e) =>
                                  setMapping((prev) =>
                                    prev.map((x) =>
                                      x.header === m.header ? { ...x, customKey: e.target.value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) } : x
                                    )
                                  )
                                }
                                placeholder="field key"
                                aria-label={`Custom field key for ${m.header}`}
                                className="mt-1 w-full px-2 py-1 rounded-lg border border-[#E9E4DD] text-[11px] font-mono"
                              />
                            )}
                            {info?.hint && m.field !== 'skip' && <p className="mt-1 text-[10px] text-stone-400">{info.hint}</p>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. Review */}
          {step === 'review' && summary && (
            <div className="space-y-5">
              {importError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {importError}
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Stat label="Ready to import" value={summary.valid - summary.duplicates} tone="lime" />
                <Stat label="Subscribed" value={summary.subscribed} />
                <Stat label="Unsubscribed" value={summary.unsubscribed + summary.bounced} hint="Kept unsubscribed and suppressed" />
                <Stat label="Rows skipped" value={summary.skipped} tone={summary.skipped ? 'amber' : undefined} />
              </div>

              {(summary.invalidAddresses > 0 || summary.riskyAddresses > 0) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <b>{summary.invalidAddresses.toLocaleString()}</b> addresses failed validation. New ones are left out.{' '}
                  <b>{summary.riskyAddresses.toLocaleString()}</b> are risky (unverifiable, disposable or role addresses like info@).
                </div>
              )}

              <label className="flex items-start gap-2 text-xs text-stone-700">
                <input
                  type="checkbox"
                  checked={includeRisky}
                  onChange={(e) => setIncludeRisky(e.target.checked)}
                  className="mt-0.5 rounded border-stone-300"
                />
                <span>
                  <b>Include role and throwaway addresses anyway.</b> New addresses like info@ or from disposable inbox
                  services are left out otherwise. Mistyped and dead addresses are always left out.
                </span>
              </label>

              {summary.skippedReasons.length > 0 && (
                <p className="text-xs text-stone-500">
                  Skipped: {summary.skippedReasons.map((r) => `${r.count} × ${r.reason.toLowerCase()}`).join(', ')}.
                  {summary.duplicates > 0 && ` ${summary.duplicates} duplicate rows are merged.`}
                </p>
              )}

              <div>
                <h4 className="text-[11px] font-medium  text-stone-600 mb-2">
                  Tags ({summary.tags.length}
                  {extraTag.trim() ? ' + 1 for this import' : ''})
                </h4>
                {summary.tags.length === 0 ? (
                  <p className="text-xs text-stone-400">No tags in this file.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto p-2 rounded-xl border border-[#E9E4DD] bg-[#F7F5F2]">
                    {summary.tags.map((t) => {
                      const color = existingTags.find((x) => x.name === t.name)?.color || t.color;
                      return (
                        <span
                          key={t.name}
                          className="px-2 py-0.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5"
                          style={{ backgroundColor: `${color}14`, borderColor: `${color}40`, color }}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                          {t.name}
                          <span className="text-stone-500 font-medium">{t.count.toLocaleString()}</span>
                          {!existingTagNames.has(t.name) && <span className="text-[9px]  text-stone-400">new</span>}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {summary.countries.length > 0 && (
                <p className="text-xs text-stone-500">
                  <b className="text-stone-700">Location known for {summary.countries.reduce((s, c) => s + c.count, 0).toLocaleString()} contacts:</b>{' '}
                  {summary.countries.slice(0, 6).map((c) => `${c.value} ${c.count.toLocaleString()}`).join(' · ')}
                </p>
              )}

              <p className="text-[11px] text-stone-400">
                Imports don’t trigger automations, sequences or welcome emails.
              </p>
            </div>
          )}

          {/* 4. Importing */}
          {step === 'importing' && (
            <div className="py-10 text-center space-y-4">
              <Loader2 className="w-8 h-8 mx-auto animate-spin text-[#5d9a00]" />
              <p className="text-sm font-medium text-stone-800">
                Importing {progress.toLocaleString()} of {records.length.toLocaleString()}
              </p>
              <div className="h-2 max-w-md mx-auto rounded-full bg-[#EFEBE5] overflow-hidden">
                <div
                  className="h-full bg-[#1A1A1A] transition-all"
                  style={{ width: `${records.length ? (progress / records.length) * 100 : 0}%` }}
                />
              </div>
              <p className="text-xs text-stone-500">Keep this window open until it finishes.</p>
              <button
                type="button"
                onClick={() => (cancelled.current = true)}
                className="text-xs text-stone-500 underline hover:text-stone-800"
              >
                Stop after this batch
              </button>
            </div>
          )}

          {/* 5. Done */}
          {step === 'done' && (
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-8 h-8 text-[#5d9a00]" />
                <div>
                  <p className="text-sm font-medium text-stone-900">
                    {cancelled.current ? 'Import stopped' : 'Import finished'}
                  </p>
                  <p className="text-xs text-stone-500">
                    {(totals.created + totals.updated).toLocaleString()} subscribers saved from {fileName}.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Stat label="New" value={totals.created} tone="lime" />
                <Stat label="Updated" value={totals.updated} />
                <Stat label="Unsubscribed" value={totals.unsubscribed + totals.bounced} />
                <Stat label="Never emailed (invalid)" value={totals.invalidAddresses} />
              </div>
              {Object.keys(totals.leftOut).length > 0 && (
                <p className="text-xs text-stone-500">
                  <b className="text-stone-700">Left out:</b>{' '}
                  {Object.entries(totals.leftOut)
                    .map(([reason, n]) => `${n.toLocaleString()} × ${LEFT_OUT_REASONS[reason] || reason}`)
                    .join(', ')}
                  .
                </p>
              )}
              {totals.unchanged > 0 && (
                <p className="text-xs text-stone-500">{totals.unchanged.toLocaleString()} existing subscribers were left unchanged.</p>
              )}
              {totals.tagsCreated.length > 0 && (
                <div>
                  <h4 className="text-[11px] font-medium  text-stone-600 mb-2">
                    {totals.tagsCreated.length} new tags
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {totals.tagsCreated.map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-md text-[11px] font-semibold border"
                        style={{ backgroundColor: `${tagColorFor(t)}14`, borderColor: `${tagColorFor(t)}40`, color: tagColorFor(t) }}
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </ModalBody>

        <ModalFooter className="justify-between gap-3">
          <div className="text-[11px] text-stone-500">
            {step === 'map' && !emailMapped && <span className="text-rose-600 font-semibold">Map exactly one column to Email.</span>}
            {step === 'map' && emailMapped && duplicateFields.length > 0 && (
              <span className="text-amber-700 font-semibold">More than one column is mapped to: {duplicateFields.join(', ')}.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {(step === 'map' || step === 'review') && (
              <button
                type="button"
                onClick={() => (step === 'map' ? reset() : setStep('map'))}
                className="px-4 py-2 text-xs font-semibold text-stone-600 hover:text-stone-900 flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            )}
            {step === 'map' && (
              <button
                type="button"
                disabled={!emailMapped || duplicateFields.length > 0}
                onClick={() => {
                  setImportError(null);
                  setNextBatch(0);
                  setStep('review');
                }}
                className="px-5 py-2.5 bg-[#1A1A1A] hover:bg-black text-white text-xs font-medium rounded-xl flex items-center gap-1.5 disabled:opacity-50"
              >
                Review import <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            {step === 'review' && summary && (
              <button
                type="button"
                disabled={records.length === 0}
                onClick={() => {
                  if (nextBatch === 0) {
                    setTotals(EMPTY_TOTALS);
                    setProgress(0);
                  }
                  runImport(nextBatch);
                }}
                className="px-5 py-2.5 bg-[#1A1A1A] hover:bg-black text-white text-xs font-medium rounded-xl flex items-center gap-1.5 disabled:opacity-50"
              >
                {nextBatch > 0 ? 'Resume import' : `Import ${(summary.valid - summary.duplicates).toLocaleString()} subscribers`}
              </button>
            )}
            {step === 'done' && (
              <button
                type="button"
                onClick={close}
                className="px-5 py-2.5 bg-[#1A1A1A] hover:bg-black text-white text-xs font-medium rounded-xl"
              >
                View subscribers
              </button>
            )}
          </div>
        </ModalFooter>
    </Modal>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: 'lime' | 'amber' }) {
  const toneClass =
    tone === 'lime'
      ? 'bg-[#E9F4EC] border-[#CFE5D5]'
      : tone === 'amber'
      ? 'bg-amber-50 border-amber-200'
      : 'bg-white border-[#E9E4DD]';
  return (
    <div className={`p-3 rounded-xl border ${toneClass}`} title={hint}>
      <p className="text-[10px] font-medium  text-stone-500">{label}</p>
      <p className="text-xl font-medium text-stone-900 mt-0.5">{value.toLocaleString()}</p>
    </div>
  );
}
