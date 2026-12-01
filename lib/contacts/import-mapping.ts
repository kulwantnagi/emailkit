/**
 * Contact import mapping: turns rows from another platform's CSV export (Encharge, Mailchimp,
 * Kit, Brevo, ActiveCampaign or a hand-made sheet) into clean contact records.
 *
 * Pure and shared by the browser (column mapping and preview) and the server (re-validation),
 * so the preview always matches what gets saved.
 */

export type ImportField =
  | 'email'
  | 'firstName'
  | 'lastName'
  | 'fullName'
  | 'phone'
  | 'tags'
  | 'status'
  | 'unsubscribed'
  | 'unsubscribeReason'
  | 'createdAt'
  | 'lastActivityAt'
  | 'updatedAt'
  | 'country'
  | 'region'
  | 'city'
  | 'timezone'
  | 'source'
  | 'externalId'
  | 'validation'
  | 'validationConfidence'
  | 'disposable'
  | 'roleEmail'
  | 'custom'
  | 'skip';

export interface ImportFieldInfo {
  key: ImportField;
  label: string;
  group: 'Contact' | 'Subscription' | 'Dates' | 'Location' | 'Origin' | 'Address quality' | 'Other';
  hint: string;
}

export const IMPORT_FIELDS: ImportFieldInfo[] = [
  { key: 'email', label: 'Email', group: 'Contact', hint: 'Required. Rows without a valid address are skipped.' },
  { key: 'firstName', label: 'First name', group: 'Contact', hint: 'Used for {{firstName}} personalisation.' },
  { key: 'lastName', label: 'Last name', group: 'Contact', hint: '' },
  { key: 'fullName', label: 'Full name', group: 'Contact', hint: 'Split into first and last name when those are empty.' },
  { key: 'phone', label: 'Phone', group: 'Contact', hint: '' },
  { key: 'tags', label: 'Tags', group: 'Contact', hint: 'Comma or semicolon separated. Missing tags are created.' },
  { key: 'status', label: 'Subscription status', group: 'Subscription', hint: 'Opted out, unsubscribed, cleaned or bounced rows are imported as unsubscribed or bounced.' },
  { key: 'unsubscribed', label: 'Unsubscribed (yes/no)', group: 'Subscription', hint: 'true, yes or 1 marks the contact unsubscribed.' },
  { key: 'unsubscribeReason', label: 'Unsubscribe reason', group: 'Subscription', hint: 'Kept on the contact.' },
  { key: 'createdAt', label: 'Signed up at', group: 'Dates', hint: 'Keeps the original sign-up date.' },
  { key: 'lastActivityAt', label: 'Last activity', group: 'Dates', hint: 'Last open or click. Sets the engagement score.' },
  { key: 'updatedAt', label: 'Last updated', group: 'Dates', hint: '' },
  { key: 'country', label: 'Country', group: 'Location', hint: 'Two-letter code such as IN, or a country name.' },
  { key: 'region', label: 'Region / state', group: 'Location', hint: '' },
  { key: 'city', label: 'City', group: 'Location', hint: '' },
  { key: 'timezone', label: 'Timezone', group: 'Location', hint: 'IANA name such as Asia/Kolkata.' },
  { key: 'source', label: 'Source', group: 'Origin', hint: 'Where the contact signed up. Falls back to the import name.' },
  { key: 'externalId', label: 'ID in old platform', group: 'Origin', hint: 'Kept for tracing contacts back.' },
  { key: 'validation', label: 'Email validation result', group: 'Address quality', hint: 'valid, unknown/risky or invalid. Invalid addresses are never emailed.' },
  { key: 'validationConfidence', label: 'Validation confidence', group: 'Address quality', hint: 'Below 80 marks the address risky.' },
  { key: 'disposable', label: 'Disposable email', group: 'Address quality', hint: 'true marks the address risky.' },
  { key: 'roleEmail', label: 'Role email (info@, sales@)', group: 'Address quality', hint: 'true marks the address risky.' },
  { key: 'custom', label: 'Custom field', group: 'Other', hint: 'Saved under the contact’s custom fields.' },
  { key: 'skip', label: 'Don’t import', group: 'Other', hint: '' },
];

export type ImportStatus = 'SUBSCRIBED' | 'UNSUBSCRIBED' | 'BOUNCED';
export type EmailValidation = 'VALID' | 'RISKY' | 'INVALID' | 'UNCHECKED';

export interface ImportRecord {
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  tags: string[];
  status: ImportStatus;
  createdAt: string | null;
  lastEngagedAt: string | null;
  updatedAt: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  source: string | null;
  externalId: string | null;
  emailValidation: EmailValidation;
  customFields: Record<string, string>;
}

export interface ColumnMapping {
  header: string;
  field: ImportField;
  /** Custom field key, for field === 'custom'. */
  customKey?: string;
}

const norm = (h: string) => h.replace(/^﻿/, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Header names other platforms use, normalised (lower case, punctuation as spaces).
const SYNONYMS: Array<[ImportField, string[]]> = [
  ['email', ['email', 'email address', 'e mail', 'emailaddress', 'subscriber email', 'contact email']],
  ['firstName', ['first name', 'firstname', 'fname', 'given name', 'first']],
  ['lastName', ['last name', 'lastname', 'lname', 'surname', 'family name', 'last']],
  ['fullName', ['full name', 'name', 'fullname', 'contact name', 'subscriber name']],
  ['phone', ['phone', 'phone number', 'mobile', 'mobile number', 'telephone', 'sms', 'whatsapp']],
  ['tags', ['tags', 'tag', 'labels', 'segments', 'lists']],
  ['status', ['marketing emails', 'status', 'subscription status', 'subscriber status', 'email status', 'opt in status', 'member status']],
  ['unsubscribed', ['unsubscribed', 'is unsubscribed', 'opted out', 'email opt out']],
  ['unsubscribeReason', ['unsubscribe reason', 'unsub reason', 'opt out reason']],
  ['createdAt', ['created at', 'created', 'date added', 'signup date', 'sign up date', 'subscribed at', 'optin time', 'opt in time', 'created on', 'subscribe date', 'date subscribed']],
  ['lastActivityAt', ['last activity', 'last activity at', 'last engaged', 'last open', 'last opened', 'last active', 'last engagement']],
  ['updatedAt', ['updated at', 'last changed', 'last updated', 'modified', 'updated']],
  ['country', ['country', 'country code', 'cc']],
  ['region', ['region', 'state', 'province', 'region code']],
  ['city', ['city', 'town']],
  ['timezone', ['timezone', 'time zone', 'tz']],
  ['source', ['origin source label', 'source', 'lead source', 'signup source', 'referrer']],
  ['externalId', ['id', 'contact id', 'subscriber id', 'euid', 'leid', 'uuid']],
  ['validation', ['email validation result', 'email validation', 'validation', 'verification status', 'email status check']],
  ['validationConfidence', ['email validation confidence', 'validation confidence', 'confidence']],
  ['disposable', ['disposable email', 'disposable', 'is disposable']],
  ['roleEmail', ['role email', 'role account', 'is role']],
];

// Columns some platforms export that carry nothing worth keeping.
const SKIP_BY_DEFAULT = new Set([
  'added to encharge', // a copy of "Created At"
  'lead score',
  'ip',
  'ip address',
  'browser',
  'user agent',
  'origin source', // the generic kind ("Flow"); the label column is the useful one
  'member rating',
  'confirm time',
  'confirm ip',
  'optin ip',
  'gmtoff',
  'dstoff',
  'latitude',
  'longitude',
]);

export function guessField(header: string): ImportField {
  const h = norm(header);
  if (!h) return 'skip';
  if (SKIP_BY_DEFAULT.has(h)) return 'skip';
  for (const [field, names] of SYNONYMS) {
    if (names.includes(h)) return field;
  }
  return 'custom';
}

export function customKeyFor(header: string): string {
  const words = norm(header).split(' ').filter(Boolean);
  if (words.length === 0) return 'field';
  return words.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join('').slice(0, 40);
}

export interface Provider {
  id: 'encharge' | 'mailchimp' | 'kit' | 'brevo' | 'activecampaign' | 'generic';
  label: string;
}

export function detectProvider(headers: string[]): Provider {
  const set = new Set(headers.map(norm));
  if (set.has('added to encharge') || set.has('origin source label')) return { id: 'encharge', label: 'Encharge' };
  if (set.has('member rating') || set.has('leid') || set.has('euid')) return { id: 'mailchimp', label: 'Mailchimp' };
  if (set.has('first name') && set.has('subscriber id') && set.has('state')) return { id: 'kit', label: 'Kit' };
  if (set.has('email blacklisted') || set.has('sms blacklisted')) return { id: 'brevo', label: 'Brevo' };
  if (set.has('contact id') && set.has('date created') && set.has('date updated')) return { id: 'activecampaign', label: 'ActiveCampaign' };
  return { id: 'generic', label: 'CSV' };
}

/** One mapping per header. Only the first column claiming a built-in field gets it. */
export function autoMap(headers: string[]): ColumnMapping[] {
  const claimed = new Set<ImportField>();
  return headers.map((header) => {
    let field = guessField(header);
    if (field !== 'custom' && field !== 'skip') {
      if (claimed.has(field)) field = 'skip';
      else claimed.add(field);
    }
    return field === 'custom' ? { header, field, customKey: customKeyFor(header) } : { header, field };
  });
}

// ---------------------------------------------------------------------------
// Value cleaning

const EMAIL_RE = /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[a-z0-9-]{2,}$/i;

export function cleanEmail(value: unknown): string | null {
  const email = String(value ?? '').trim().toLowerCase();
  return email.length <= 254 && EMAIL_RE.test(email) ? email : null;
}

const collapse = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** Title-cases a name typed entirely in lower or upper case ("prakash singh" -> "Prakash Singh"). */
function tidyName(value: unknown): string | null {
  const s = collapse(value).slice(0, 80);
  if (!s || s.includes('@') || !/\p{L}/u.test(s)) return null;
  if (s !== s.toLowerCase() && s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s\-'.])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}

/**
 * Cleans the name fields. Some platforms copy the first name into the last name
 * ("Pradnya Pradnya") or append it twice ("Sanjay Pandey" + "Pandey").
 */
export function cleanName(first: unknown, last: unknown, full?: unknown): { firstName: string | null; lastName: string | null } {
  let f = tidyName(first);
  let l = tidyName(last);
  if (!f && !l) {
    const whole = tidyName(full);
    if (whole) {
      const parts = whole.split(' ');
      f = parts[0];
      l = parts.slice(1).join(' ') || null;
    }
  }
  if (f && l && f.toLowerCase() === l.toLowerCase()) l = null;
  if (f && l && f.toLowerCase().endsWith(' ' + l.toLowerCase())) {
    f = f.slice(0, f.length - l.length - 1).trim() || f;
  }
  if (!f && l) {
    f = l;
    l = null;
  }
  return { firstName: f, lastName: l };
}

export function cleanPhone(value: unknown): string | null {
  const raw = collapse(value);
  if (!raw) return null;
  const plus = raw.startsWith('+') || raw.startsWith('00');
  const digits = raw.replace(/\D/g, '').replace(/^00/, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return (plus ? '+' : '') + digits;
}

export function parseTags(value: unknown): string[] {
  const seen = new Set<string>();
  for (const part of String(value ?? '').split(/[,;|]/)) {
    const tag = collapse(part).slice(0, 64);
    if (tag) seen.add(tag);
  }
  return [...seen];
}

const truthy = (v: unknown) => /^(true|yes|y|1|opted out|unsubscribed)$/i.test(collapse(v));

export function parseStatus(value: unknown): ImportStatus | null {
  const v = collapse(value).toLowerCase();
  if (!v) return null;
  if (/(bounce|cleaned|invalid|hard)/.test(v)) return 'BOUNCED';
  if (/(unsub|opted out|opt out|optout|blacklist|blocklist|blocked|inactive|cancel|complain|spam)/.test(v)) return 'UNSUBSCRIBED';
  if (/(subscribed|opted in|opt in|active|confirmed|yes|true)/.test(v)) return 'SUBSCRIBED';
  return null;
}

/**
 * Dates as other platforms export them: ISO 8601, "12/30/2025, 1:57 PM" (month first unless
 * the first number is over 12), "2025-12-30 13:57:00" or unix seconds/milliseconds.
 * Dates without a zone are read in the importing person's local time.
 */
export function parseImportDate(value: unknown, now: Date = new Date()): Date | null {
  const v = collapse(value);
  if (!v) return null;
  let d: Date | null = null;

  const us = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[,\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?)?$/i);
  if (us) {
    let [a, b] = [Number(us[1]), Number(us[2])];
    if (a > 12 && b <= 12) [a, b] = [b, a];
    let hour = Number(us[4] || 0);
    const ampm = us[7]?.toLowerCase().replace(/\./g, '');
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    d = new Date(Number(us[3]), a - 1, b, hour, Number(us[5] || 0), Number(us[6] || 0));
    if (d.getMonth() !== a - 1) d = null; // 2/31 and the like
  } else if (/^\d{10}$|^\d{13}$/.test(v)) {
    d = new Date(v.length === 10 ? Number(v) * 1000 : Number(v));
  } else if (/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}(:\d{2})?)?$/.test(v)) {
    const [datePart, timePart = '00:00:00'] = v.split(' ');
    const [y, m, day] = datePart.split('-').map(Number);
    const [hh, mm, ss = 0] = timePart.split(':').map(Number);
    d = new Date(y, m - 1, day, hh, mm, ss);
  } else if (/^\d{4}-\d{2}-\d{2}T/.test(v)) {
    d = new Date(v);
  }

  if (!d || isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  if (year < 1995 || d.getTime() > now.getTime() + 24 * 3600 * 1000) return null;
  return d;
}

const COUNTRY_NAMES: Record<string, string> = {
  india: 'IN', bharat: 'IN', pakistan: 'PK', bangladesh: 'BD', nepal: 'NP', 'sri lanka': 'LK',
  'united states': 'US', usa: 'US', 'united states of america': 'US', 'united kingdom': 'GB', uk: 'GB',
  england: 'GB', canada: 'CA', australia: 'AU', 'united arab emirates': 'AE', uae: 'AE',
  'saudi arabia': 'SA', singapore: 'SG', germany: 'DE', france: 'FR', netherlands: 'NL',
  'south korea': 'KR', korea: 'KR', japan: 'JP', brazil: 'BR', nigeria: 'NG', kenya: 'KE',
  'south africa': 'ZA', indonesia: 'ID', philippines: 'PH', malaysia: 'MY', estonia: 'EE',
};

export function cleanCountry(value: unknown): string | null {
  const v = collapse(value);
  if (!v) return null;
  if (/^[a-z]{2}$/i.test(v)) return v.toUpperCase();
  return COUNTRY_NAMES[v.toLowerCase()] ?? v.slice(0, 56);
}

export function cleanTimezone(value: unknown): string | null {
  const v = collapse(value);
  if (!v || !/^[A-Za-z_]+(\/[A-Za-z0-9_+\-]+){0,2}$/.test(v)) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: v });
    return v;
  } catch {
    return null;
  }
}

function validationOf(result: unknown, confidence: unknown, disposable: unknown, role: unknown, hasAny: boolean): EmailValidation {
  const r = collapse(result).toLowerCase();
  if (/(invalid|undeliverable|bad|reject)/.test(r)) return 'INVALID';
  if (truthy(disposable) || truthy(role)) return 'RISKY';
  if (/(unknown|risky|catch|accept all|accept_all|unverifiable)/.test(r)) return 'RISKY';
  const conf = Number(collapse(confidence));
  if (collapse(confidence) && !isNaN(conf) && conf < 80) return 'RISKY';
  if (/(valid|deliverable|ok)/.test(r)) return 'VALID';
  return hasAny ? 'VALID' : 'UNCHECKED';
}

const text = (v: unknown, max = 120) => collapse(v).slice(0, max) || null;

export interface MapOptions {
  /** Used when the row has no source of its own, e.g. "Encharge import". */
  defaultSource?: string | null;
  now?: Date;
}

export type MapResult = { ok: true; record: ImportRecord } | { ok: false; reason: string };

export function mapRow(row: Record<string, unknown>, mapping: ColumnMapping[], opts: MapOptions = {}): MapResult {
  const pick: Partial<Record<ImportField, unknown>> = {};
  const custom: Record<string, string> = {};
  for (const m of mapping) {
    const value = row[m.header];
    if (m.field === 'skip') continue;
    if (m.field === 'custom') {
      const v = text(value, 500);
      if (v) custom[(m.customKey || customKeyFor(m.header)).slice(0, 40)] = v;
      continue;
    }
    pick[m.field] = value;
  }

  const email = cleanEmail(pick.email);
  if (!email) return { ok: false, reason: collapse(pick.email) ? 'Invalid email address' : 'No email address' };

  const { firstName, lastName } = cleanName(pick.firstName, pick.lastName, pick.fullName);

  let status: ImportStatus = parseStatus(pick.status) ?? 'SUBSCRIBED';
  if (status === 'SUBSCRIBED' && truthy(pick.unsubscribed)) status = 'UNSUBSCRIBED';

  const reason = text(pick.unsubscribeReason, 300);
  if (reason) custom.unsubscribeReason = reason;

  const iso = (v: unknown) => parseImportDate(v, opts.now)?.toISOString() ?? null;
  const hasValidation = ['validation', 'validationConfidence', 'disposable', 'roleEmail'].some((k) => collapse(pick[k as ImportField]));

  return {
    ok: true,
    record: {
      email,
      firstName,
      lastName,
      phone: cleanPhone(pick.phone),
      tags: parseTags(pick.tags),
      status,
      createdAt: iso(pick.createdAt),
      lastEngagedAt: iso(pick.lastActivityAt),
      updatedAt: iso(pick.updatedAt),
      country: cleanCountry(pick.country),
      region: text(pick.region, 60),
      city: text(pick.city, 80),
      timezone: cleanTimezone(pick.timezone),
      source: text(pick.source, 80) ?? (opts.defaultSource ? collapse(opts.defaultSource).slice(0, 80) : null),
      externalId: text(pick.externalId, 80),
      emailValidation: validationOf(pick.validation, pick.validationConfidence, pick.disposable, pick.roleEmail, hasValidation),
      customFields: custom,
    },
  };
}

// ---------------------------------------------------------------------------
// Server-side re-validation of records sent by the browser

const STATUSES: ImportStatus[] = ['SUBSCRIBED', 'UNSUBSCRIBED', 'BOUNCED'];
const VALIDATIONS: EmailValidation[] = ['VALID', 'RISKY', 'INVALID', 'UNCHECKED'];

function isoOrNull(v: unknown, now: Date): string | null {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime()) || d.getFullYear() < 1995 || d.getTime() > now.getTime() + 24 * 3600 * 1000) return null;
  return d.toISOString();
}

/** Rebuilds a record from untrusted JSON, applying the same limits as mapRow. */
export function sanitizeRecord(input: any, now: Date = new Date()): ImportRecord | null {
  if (!input || typeof input !== 'object') return null;
  const email = cleanEmail(input.email);
  if (!email) return null;
  const { firstName, lastName } = cleanName(input.firstName, input.lastName);
  const custom: Record<string, string> = {};
  if (input.customFields && typeof input.customFields === 'object' && !Array.isArray(input.customFields)) {
    for (const [k, v] of Object.entries(input.customFields).slice(0, 40)) {
      const key = String(k).replace(/[^A-Za-z0-9_]/g, '').slice(0, 40);
      const val = text(v, 500);
      if (key && val) custom[key] = val;
    }
  }
  return {
    email,
    firstName,
    lastName,
    phone: cleanPhone(input.phone),
    tags: (Array.isArray(input.tags) ? input.tags : []).flatMap((t: unknown) => parseTags(t)).slice(0, 50),
    status: STATUSES.includes(input.status) ? input.status : 'SUBSCRIBED',
    createdAt: isoOrNull(input.createdAt, now),
    lastEngagedAt: isoOrNull(input.lastEngagedAt, now),
    updatedAt: isoOrNull(input.updatedAt, now),
    country: cleanCountry(input.country),
    region: text(input.region, 60),
    city: text(input.city, 80),
    timezone: cleanTimezone(input.timezone),
    source: text(input.source, 80),
    externalId: text(input.externalId, 80),
    emailValidation: VALIDATIONS.includes(input.emailValidation) ? input.emailValidation : 'UNCHECKED',
    customFields: custom,
  };
}

// ---------------------------------------------------------------------------
// Tag colours by what the tag is for, so imported tags are readable at a glance

export function tagColorFor(name: string): string {
  const n = name.toLowerCase();
  if (/(buyer|customer|purchas|paid|member|student|client)/.test(n)) return '#16A34A'; // customers
  if (/(recording|replay|access)/.test(n)) return '#0891B2'; // content access
  if (/(webinar|masterclass|workshop|live|event|bootcamp)/.test(n)) return '#2563EB'; // events
  if (/(playbook|library|prompt|lead|guide|ebook|checklist|template|tool|freebie|download)/.test(n)) return '#D97706'; // lead magnets
  if (/(app|editor|trial|signup|sign-up)/.test(n)) return '#7C3AED'; // product
  return '#64748B';
}

// ---------------------------------------------------------------------------
// Preview summary

export interface ImportSummary {
  total: number;
  valid: number;
  skipped: number;
  subscribed: number;
  unsubscribed: number;
  bounced: number;
  invalidAddresses: number;
  riskyAddresses: number;
  duplicates: number;
  tags: Array<{ name: string; count: number; color: string }>;
  countries: Array<{ value: string; count: number }>;
  skippedReasons: Array<{ reason: string; count: number }>;
}

export function summarise(results: MapResult[]): ImportSummary {
  const tagCounts = new Map<string, number>();
  const countryCounts = new Map<string, number>();
  const reasons = new Map<string, number>();
  const seen = new Set<string>();
  const s: ImportSummary = {
    total: results.length, valid: 0, skipped: 0, subscribed: 0, unsubscribed: 0, bounced: 0,
    invalidAddresses: 0, riskyAddresses: 0, duplicates: 0, tags: [], countries: [], skippedReasons: [],
  };
  for (const r of results) {
    if (!r.ok) {
      s.skipped++;
      reasons.set(r.reason, (reasons.get(r.reason) || 0) + 1);
      continue;
    }
    const rec = r.record;
    if (seen.has(rec.email)) s.duplicates++;
    seen.add(rec.email);
    s.valid++;
    if (rec.status === 'SUBSCRIBED') s.subscribed++;
    else if (rec.status === 'UNSUBSCRIBED') s.unsubscribed++;
    else s.bounced++;
    if (rec.emailValidation === 'INVALID') s.invalidAddresses++;
    if (rec.emailValidation === 'RISKY') s.riskyAddresses++;
    for (const t of rec.tags) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    if (rec.country) countryCounts.set(rec.country, (countryCounts.get(rec.country) || 0) + 1);
  }
  s.tags = [...tagCounts.entries()]
    .map(([name, count]) => ({ name, count, color: tagColorFor(name) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  s.countries = [...countryCounts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
  s.skippedReasons = [...reasons.entries()].map(([reason, count]) => ({ reason, count }));
  return s;
}
