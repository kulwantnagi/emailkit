import { db } from '@/lib/db';
import { calculateEngagementScore } from '@/lib/engagement';
import { tagColorFor, type EmailValidation, type ImportRecord } from '@/lib/contacts/import-mapping';
import { cachedMxLookupMany, checkAddress, validationFor, type AddressVerdict } from '@/lib/deliverability/address-check';

/**
 * Bulk contact import. Each batch costs a fixed seven SQL statements however many rows
 * it holds (rows travel as one JSON parameter and are expanded with json_each), so a
 * large list imports within D1's per-request query limit.
 *
 * Imports never fire automations or welcome emails: these people signed up elsewhere,
 * often months ago, and a workflow greeting thousands of them at once would read as spam.
 */

export const MAX_IMPORT_BATCH = 250;

export interface BulkImportOptions {
  /** Tags added to every imported contact, e.g. "imported-from-encharge". */
  extraTags?: string[];
  /** When false, contacts that already exist are left exactly as they are. */
  updateExisting?: boolean;
  /** Also import new role (info@) and throwaway addresses, marked risky. */
  includeRisky?: boolean;
  now?: Date;
}

export interface BulkImportResult {
  created: number;
  updated: number;
  unchanged: number;
  unsubscribed: number;
  bounced: number;
  invalidAddresses: number;
  tagsCreated: string[];
  tagLinks: number;
  /** New subscribers not imported, counted by reason: syntax, typo, trap, no_mx, verifier, role, disposable. */
  leftOut: Record<string, number>;
}

/** Contact columns read before merging. */
export interface ExistingContact {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  status: string;
  customFields: string | null;
  lastEngagedAt: string | null;
  createdAt: string;
  source: string | null;
  externalId: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  emailValidation: string;
}

export interface ContactRow {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  status: string;
  customFields: string;
  engagementScore: number;
  lastEngagedAt: string | null;
  createdAt: string;
  updatedAt: string;
  source: string | null;
  externalId: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  emailValidation: string;
}

const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const earlier = (a: string | null, b: string | null) => (!a ? b : !b ? a : a < b ? a : b);

function parseJson(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Decides the saved row for one imported record.
 * - A new contact takes the record's status, unless the address is on the suppression list.
 * - An existing contact is never re-subscribed by an import; it can only move to unsubscribed
 *   or bounced when the old platform says so.
 * - Known values are kept when the import has none, and the earliest sign-up date wins.
 */
export function mergeImportedContact(
  record: ImportRecord,
  existing: ExistingContact | null,
  suppression: string | null,
  now: Date,
  newId: () => string
): ContactRow {
  const nowIso = now.toISOString();

  let status: string;
  if (existing) {
    const canDowngrade = existing.status === 'SUBSCRIBED' || existing.status === 'PENDING' || existing.status === 'DORMANT';
    status = canDowngrade && record.status !== 'SUBSCRIBED' ? record.status : existing.status;
  } else if (suppression) {
    status = suppression === 'BOUNCED' || suppression === 'COMPLAINT' ? 'BOUNCED' : 'UNSUBSCRIBED';
    if (record.status === 'BOUNCED') status = 'BOUNCED';
  } else {
    status = record.status;
  }

  const createdAt = existing ? earlier(existing.createdAt, record.createdAt) || nowIso : record.createdAt || nowIso;
  const lastEngagedAt = later(existing?.lastEngagedAt ?? null, record.lastEngagedAt);
  const engagementScore = calculateEngagementScore(lastEngagedAt ? new Date(lastEngagedAt) : null, new Date(createdAt)).score;

  const customFields = { ...parseJson(existing?.customFields ?? null), ...record.customFields };

  return {
    id: existing?.id ?? newId(),
    email: record.email,
    firstName: record.firstName ?? existing?.firstName ?? null,
    lastName: record.lastName ?? existing?.lastName ?? null,
    phone: record.phone ?? existing?.phone ?? null,
    status,
    customFields: JSON.stringify(customFields),
    engagementScore,
    lastEngagedAt,
    createdAt,
    // Keep the old platform's "last updated" for new contacts, so an imported unsubscribe
    // doesn't show up as happening today in the growth charts.
    updatedAt: existing ? nowIso : record.updatedAt || createdAt,
    // The first known source is where the person really came from.
    source: existing?.source ?? record.source,
    externalId: record.externalId ?? existing?.externalId ?? null,
    country: record.country ?? existing?.country ?? null,
    region: record.region ?? existing?.region ?? null,
    city: record.city ?? existing?.city ?? null,
    timezone: record.timezone ?? existing?.timezone ?? null,
    emailValidation:
      record.emailValidation === 'UNCHECKED' ? existing?.emailValidation ?? 'UNCHECKED' : record.emailValidation,
  };
}

/** Same email twice in one batch: later rows win field by field, tags are combined. */
export function dedupeRecords(records: ImportRecord[]): ImportRecord[] {
  const byEmail = new Map<string, ImportRecord>();
  for (const rec of records) {
    const prev = byEmail.get(rec.email);
    if (!prev) {
      byEmail.set(rec.email, { ...rec, tags: [...rec.tags] });
      continue;
    }
    const merged: ImportRecord = { ...prev };
    for (const [k, v] of Object.entries(rec) as Array<[keyof ImportRecord, any]>) {
      if (v !== null && v !== undefined && k !== 'tags' && k !== 'customFields') (merged as any)[k] = v;
    }
    merged.tags = [...new Set([...prev.tags, ...rec.tags])];
    merged.customFields = { ...prev.customFields, ...rec.customFields };
    if (prev.status !== 'SUBSCRIBED' && rec.status === 'SUBSCRIBED') merged.status = prev.status;
    byEmail.set(rec.email, merged);
  }
  return [...byEmail.values()];
}

const STRENGTH: Record<EmailValidation, number> = { UNCHECKED: 0, VALID: 1, RISKY: 2, INVALID: 3 };

/** Our own check of each new address, with one MX lookup per distinct domain in the batch. */
async function checkNewAddresses(emails: string[]): Promise<Map<string, AddressVerdict>> {
  const domains = new Set<string>();
  // A first pass with no DNS collects the domains that still need a lookup.
  for (const email of emails) {
    await checkAddress(email, {
      lookupMx: async (domain) => {
        domains.add(domain);
        return null;
      },
    });
  }
  const mx = await cachedMxLookupMany([...domains]);
  const verdicts = new Map<string, AddressVerdict>();
  for (const email of emails) {
    verdicts.set(email, await checkAddress(email, { lookupMx: async (domain) => mx.get(domain) ?? null }));
  }
  return verdicts;
}

const newId = () => crypto.randomUUID().replace(/-/g, '');

const CONTACT_COLUMNS = [
  'id', 'email', 'firstName', 'lastName', 'phone', 'status', 'customFields', 'engagementScore',
  'lastEngagedAt', 'createdAt', 'updatedAt', 'source', 'externalId', 'country', 'region', 'city',
  'timezone', 'emailValidation',
] as const;

const quote = (c: string) => `"${c}"`;

export async function importContactBatch(input: ImportRecord[], opts: BulkImportOptions = {}): Promise<BulkImportResult> {
  const now = opts.now ?? new Date();
  const updateExisting = opts.updateExisting !== false;
  const extraTags = opts.extraTags ?? [];
  const records = dedupeRecords(input).slice(0, MAX_IMPORT_BATCH);
  const result: BulkImportResult = {
    created: 0, updated: 0, unchanged: 0, unsubscribed: 0, bounced: 0, invalidAddresses: 0, tagsCreated: [], tagLinks: 0, leftOut: {},
  };
  if (records.length === 0) return result;

  const emails = JSON.stringify(records.map((r) => r.email));

  // 1-2. What we already know about these addresses.
  const existingRows = await db.$queryRawUnsafe<ExistingContact[]>(
    `SELECT ${CONTACT_COLUMNS.filter((c) => c !== 'engagementScore' && c !== 'updatedAt').map(quote).join(', ')}
       FROM "Contact" WHERE "email" IN (SELECT value FROM json_each(?))`,
    emails
  );
  const suppressionRows = await db.$queryRawUnsafe<Array<{ email: string; reason: string }>>(
    `SELECT "email", "reason" FROM "Suppression" WHERE "email" IN (SELECT value FROM json_each(?))`,
    emails
  );
  const existing = new Map(existingRows.map((r) => [r.email, r]));
  const suppressed = new Map(suppressionRows.map((r) => [r.email, r.reason]));

  // Only new addresses are checked: contacts already in the list are updated as before.
  const verdicts = await checkNewAddresses(records.filter((r) => !existing.has(r.email)).map((r) => r.email));

  const rows: ContactRow[] = [];
  const tagLinks: Array<{ e: string; t: string }> = [];
  const newSuppressions: Array<{ id: string; email: string; reason: string; createdAt: string }> = [];

  for (const rec of records) {
    const prior = existing.get(rec.email) ?? null;
    if (prior && !updateExisting) {
      result.unchanged++;
      continue;
    }
    const verdict = verdicts.get(rec.email);
    // A stronger verdict from a verifier's column in the CSV wins over ours.
    const ours = verdict ? validationFor(verdict) : 'UNCHECKED';
    const emailValidation = STRENGTH[ours] > STRENGTH[rec.emailValidation] ? ours : rec.emailValidation;
    const row = mergeImportedContact({ ...rec, emailValidation }, prior, suppressed.get(rec.email) ?? null, now, newId);

    // Rows that are opted out are kept whatever the address: they are never emailed, and must stay blocked.
    if (verdict && row.status === 'SUBSCRIBED') {
      const risky = verdict.reason === 'role' || verdict.reason === 'disposable';
      const reason =
        row.emailValidation === 'INVALID'
          ? verdict.verdict === 'invalid'
            ? verdict.reason
            : 'verifier'
          : risky && !opts.includeRisky
            ? verdict.reason
            : null;
      if (reason) {
        result.leftOut[reason] = (result.leftOut[reason] ?? 0) + 1;
        continue;
      }
    }
    rows.push(row);
    if (prior) result.updated++;
    else result.created++;
    if (row.status === 'UNSUBSCRIBED') result.unsubscribed++;
    if (row.status === 'BOUNCED') result.bounced++;
    if (row.emailValidation === 'INVALID') result.invalidAddresses++;

    for (const t of new Set([...rec.tags, ...extraTags])) tagLinks.push({ e: rec.email, t });

    // Remember opt-outs from the old platform, so the address stays blocked even if the contact is deleted.
    if ((row.status === 'UNSUBSCRIBED' || row.status === 'BOUNCED') && !suppressed.has(rec.email)) {
      newSuppressions.push({ id: newId(), email: rec.email, reason: row.status === 'BOUNCED' ? 'BOUNCED' : 'UNSUBSCRIBED', createdAt: row.updatedAt });
    }
  }

  // 3. Contacts: insert new ones and update existing ones in one statement.
  if (rows.length > 0) {
    const cols = CONTACT_COLUMNS.map(quote).join(', ');
    const values = CONTACT_COLUMNS.map((c) => `json_extract(value, '$.${c}')`).join(', ');
    const updates = CONTACT_COLUMNS.filter((c) => c !== 'id' && c !== 'email')
      .map((c) => `${quote(c)} = excluded.${quote(c)}`)
      .join(', ');
    await db.$executeRawUnsafe(
      `INSERT INTO "Contact" (${cols}) SELECT ${values} FROM json_each(?) WHERE true
       ON CONFLICT("email") DO UPDATE SET ${updates}`,
      JSON.stringify(rows)
    );
  }

  // 4-6. Tags: create the missing ones, then link them.
  if (tagLinks.length > 0) {
    const names = [...new Set(tagLinks.map((l) => l.t))];
    const known = await db.$queryRawUnsafe<Array<{ name: string }>>(
      `SELECT "name" FROM "Tag" WHERE "name" IN (SELECT value FROM json_each(?))`,
      JSON.stringify(names)
    );
    const knownNames = new Set(known.map((k) => k.name));
    const missing = names.filter((n) => !knownNames.has(n));
    if (missing.length > 0) {
      const nowIso = now.toISOString();
      await db.$executeRawUnsafe(
        `INSERT OR IGNORE INTO "Tag" ("id", "name", "color", "createdAt")
         SELECT json_extract(value, '$.id'), json_extract(value, '$.name'), json_extract(value, '$.color'), json_extract(value, '$.createdAt')
         FROM json_each(?)`,
        JSON.stringify(missing.map((name) => ({ id: newId(), name, color: tagColorFor(name), createdAt: nowIso })))
      );
      result.tagsCreated = missing;
    }
    result.tagLinks = await db.$executeRawUnsafe(
      `INSERT OR IGNORE INTO "ContactTag" ("contactId", "tagId")
       SELECT c."id", t."id" FROM json_each(?) j
       JOIN "Contact" c ON c."email" = json_extract(j.value, '$.e')
       JOIN "Tag" t ON t."name" = json_extract(j.value, '$.t')`,
      JSON.stringify(tagLinks)
    );
  }

  // 7. Suppression list entries for opt-outs and bounces.
  if (newSuppressions.length > 0) {
    await db.$executeRawUnsafe(
      `INSERT INTO "Suppression" ("id", "email", "reason", "createdAt")
       SELECT json_extract(value, '$.id'), json_extract(value, '$.email'), json_extract(value, '$.reason'), json_extract(value, '$.createdAt')
       FROM json_each(?) WHERE true
       ON CONFLICT("email") DO NOTHING`,
      JSON.stringify(newSuppressions)
    );
  }

  return result;
}
