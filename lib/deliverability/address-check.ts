/**
 * Checks a new address before it joins the list: syntax, common typos, spam traps, role and
 * throwaway mailboxes, and whether its domain has a mail server.
 */
import { db } from '@/lib/db';
import { lookupMxViaDoh } from '@/lib/email/domain-check';
import type { EmailValidation } from '@/lib/contacts/import-mapping';
import { DISPOSABLE_DOMAINS } from './data/disposable-domains';
import { ROLE_LOCALS } from './data/role-locals';
import { TYPOS } from './data/typos';
import { LIMITS } from './limits';

export type AddressReason = 'syntax' | 'typo' | 'role' | 'disposable' | 'trap' | 'no_mx';

export type AddressVerdict = {
  verdict: 'ok' | 'risky' | 'invalid' | 'unknown';
  reason: AddressReason | null;
  suggestion: string | null;
};

const LOCAL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD = /^([a-z]{2,}|xn--[a-z0-9-]*[a-z0-9])$/;
const BAD_TLD = /\.(con|cmo|comm|coom|c0m)$/;
const TRAP = /spam[._-]?trap|honey[._-]?pot/;

const verdict = (v: AddressVerdict['verdict'], reason: AddressReason | null = null, suggestion: string | null = null) => ({
  verdict: v,
  reason,
  suggestion,
});

function isDisposable(domain: string): boolean {
  const labels = domain.split('.');
  // The domain itself and every parent down to two labels.
  return labels.slice(0, -1).some((_, i) => DISPOSABLE_DOMAINS.has(labels.slice(i).join('.')));
}

export async function checkAddress(
  email: string,
  deps: { lookupMx: (domain: string) => Promise<boolean | null> }
): Promise<AddressVerdict> {
  const address = email.trim().toLowerCase();
  const parts = address.split('@');
  const [local, domain] = parts;
  const labels = (domain || '').split('.');
  if (
    address.length > 254 ||
    parts.length !== 2 ||
    local.length > 64 ||
    !LOCAL.test(local) ||
    labels.length < 2 ||
    !labels.every((l) => LABEL.test(l)) ||
    !TLD.test(labels[labels.length - 1])
  ) {
    return verdict('invalid', 'syntax');
  }

  const fixed = Object.hasOwn(TYPOS, domain) ? TYPOS[domain] : BAD_TLD.test(domain) ? domain.replace(BAD_TLD, '.com') : null;
  if (fixed) return verdict('invalid', 'typo', `${local}@${fixed}`);
  if (TRAP.test(local)) return verdict('invalid', 'trap');

  const hasMx = await deps.lookupMx(domain).catch(() => null);
  if (hasMx === false) return verdict('invalid', 'no_mx');
  if (ROLE_LOCALS.has(local.split('+')[0])) return verdict('risky', 'role');
  if (isDisposable(domain)) return verdict('risky', 'disposable');
  return verdict(hasMx === null ? 'unknown' : 'ok');
}

const VALIDATION: Record<AddressVerdict['verdict'], EmailValidation> = {
  ok: 'VALID',
  risky: 'RISKY',
  invalid: 'INVALID',
  unknown: 'UNCHECKED',
};

/** What to store in Contact.emailValidation. */
export const validationFor = (v: AddressVerdict): EmailValidation => VALIDATION[v.verdict];

const MESSAGES: Partial<Record<AddressReason, string>> = {
  typo: 'That email address looks mistyped.',
  no_mx: 'This email domain cannot receive email. Check the address.',
  trap: 'This email address cannot be added.',
};

/** A new address refused at a form or the API. The message is safe to show. */
export class AddressRejectedError extends Error {
  constructor(
    public readonly reason: AddressReason | null,
    public readonly suggestion: string | null
  ) {
    const message = (reason && MESSAGES[reason]) || 'Enter a valid email address.';
    super(suggestion ? `${message} Did you mean ${suggestion}?` : message);
    this.name = 'AddressRejectedError';
  }
}

/** Fresh answers from the DomainCheck table. A database problem just means looking them up again. */
async function cachedAnswers(domains: string[], now: number): Promise<Map<string, boolean>> {
  const found = new Map<string, boolean>();
  const maxAge = LIMITS.ADDRESS.mxCacheDays * 86_400_000;
  try {
    // D1 allows 100 bound values per query.
    for (let i = 0; i < domains.length; i += 90) {
      const rows = await db.domainCheck.findMany({ where: { domain: { in: domains.slice(i, i + 90) } } });
      for (const row of rows) {
        if (row.hasMx !== null && now - new Date(row.checkedAt).getTime() < maxAge) found.set(row.domain, Boolean(row.hasMx));
      }
    }
  } catch (err) {
    console.warn('[address-check] could not read the MX cache', err);
  }
  return found;
}

async function saveAnswers(answers: Array<{ domain: string; hasMx: boolean }>, checkedAt: string): Promise<void> {
  if (answers.length === 0) return;
  try {
    // One statement however many domains, and the registry columns are left alone.
    await db.$executeRawUnsafe(
      `INSERT INTO "DomainCheck" ("domain", "hasMx", "checkedAt")
       SELECT json_extract(value, '$.domain'), json_extract(value, '$.hasMx'), json_extract(value, '$.checkedAt')
       FROM json_each(?) WHERE true
       ON CONFLICT("domain") DO UPDATE SET "hasMx" = excluded."hasMx", "checkedAt" = excluded."checkedAt"`,
      JSON.stringify(answers.map((a) => ({ ...a, checkedAt })))
    );
  } catch (err) {
    console.warn('[address-check] could not save the MX cache', err);
  }
}

/** Whether each domain has a mail server; null when it could not be found out. Never throws. */
export async function cachedMxLookupMany(domains: string[]): Promise<Map<string, boolean | null>> {
  const { mxTimeoutMs, mxConcurrency, mxBatchBudgetMs } = LIMITS.ADDRESS;
  const started = Date.now();
  const unique = [...new Set(domains)];
  const known = await cachedAnswers(unique, started);
  const result = new Map<string, boolean | null>(known);
  const queue = unique.filter((d) => !known.has(d));
  const learned: Array<{ domain: string; hasMx: boolean }> = [];

  const worker = async () => {
    for (let domain = queue.pop(); domain !== undefined; domain = queue.pop()) {
      if (Date.now() - started > mxBatchBudgetMs) return;
      try {
        const hasMx = await lookupMxViaDoh(domain, AbortSignal.timeout(mxTimeoutMs));
        result.set(domain, hasMx);
        learned.push({ domain, hasMx });
      } catch {
        result.set(domain, null);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(mxConcurrency, queue.length) }, worker));

  await saveAnswers(learned, new Date(started).toISOString());
  return result;
}

export async function cachedMxLookup(domain: string): Promise<boolean | null> {
  return (await cachedMxLookupMany([domain])).get(domain) ?? null;
}
