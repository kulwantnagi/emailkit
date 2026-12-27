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
import { suggestGmail } from './gmail-typo';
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
// The whole mailbox name, so that people called Potter are not caught.
const TRAP = /^(spam[._-]?trap|honey[._-]?pot)s?\d*$/;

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

/** Whether the text is a well-formed, lower-case ASCII mail domain. */
export function isMailDomain(domain: string): boolean {
  const labels = domain.split('.');
  return labels.length >= 2 && labels.every((l) => LABEL.test(l)) && TLD.test(labels[labels.length - 1]);
}

export async function checkAddress(
  email: string,
  deps: { lookupMx: (domain: string) => Promise<boolean | null> }
): Promise<AddressVerdict> {
  const address = email.trim().toLowerCase();
  const parts = address.split('@');
  const [local, domain] = parts;
  // A mistyped gmail.com is caught first, even when the typo breaks the domain ("gmail,com").
  const gmail = address.length <= 254 && parts.length === 2 && local.length <= 64 && LOCAL.test(local) ? suggestGmail(domain) : null;
  if (gmail) return verdict('invalid', 'typo', `${local}@${gmail}`);
  if (
    address.length > 254 ||
    parts.length !== 2 ||
    local.length > 64 ||
    !LOCAL.test(local) ||
    !isMailDomain(domain)
  ) {
    return verdict('invalid', 'syntax');
  }

  const fixed = Object.hasOwn(TYPOS, domain) ? TYPOS[domain] : BAD_TLD.test(domain) ? domain.replace(BAD_TLD, '.com') : null;
  if (fixed) return verdict('invalid', 'typo', `${local}@${fixed}`);
  if (TRAP.test(local.split('+')[0])) return verdict('invalid', 'trap');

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
    const hint = AddressRejectedError.hintFor(reason, suggestion);
    const message = hint ?? ((reason && MESSAGES[reason]) || 'Enter a valid email address.');
    super(suggestion ? `${message} Did you mean ${suggestion}?` : message);
    this.name = 'AddressRejectedError';
    this.hint = hint;
  }

  /** The sentence shown before "Did you mean …?", when the mistake has a name of its own. */
  public readonly hint: string | null;

  private static hintFor(reason: AddressReason | null, suggestion: string | null): string | null {
    if (reason === 'typo' && suggestion?.endsWith('@gmail.com')) return 'That looks like a mistyped Gmail address.';
    return null;
  }
}

// D1 allows 100 bound values per query.
const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/**
 * Fresh answers from the DomainCheck table, and which domains have a row at all.
 * A database problem just means looking them up again.
 */
async function cachedAnswers(domains: string[], now: number) {
  const fresh = new Map<string, boolean>();
  const stored = new Set<string>();
  const maxAge = LIMITS.ADDRESS.mxCacheDays * 86_400_000;
  try {
    for (const part of chunks(domains, 90)) {
      const rows = await db.domainCheck.findMany({ where: { domain: { in: part } } });
      for (const row of rows) {
        stored.add(row.domain);
        if (row.hasMx !== null && now - row.checkedAt.getTime() < maxAge) fresh.set(row.domain, row.hasMx);
      }
    }
  } catch (err) {
    console.warn('[address-check] could not read the MX cache', err);
  }
  return { fresh, stored };
}

/**
 * Written through Prisma, never raw SQL: Node and D1 store a DateTime differently, and mixed
 * formats in one column do not sort. Grouped so a large import stays within D1's query limit.
 */
async function saveAnswers(answers: Array<{ domain: string; hasMx: boolean }>, stored: Set<string>, checkedAt: Date): Promise<void> {
  try {
    for (const hasMx of [true, false]) {
      const known = answers.filter((a) => a.hasMx === hasMx && stored.has(a.domain)).map((a) => a.domain);
      // The registry columns are left alone. A domain that answers again is no longer failing.
      for (const part of chunks(known, 90)) {
        await db.domainCheck.updateMany({ where: { domain: { in: part } }, data: { hasMx, checkedAt, ...(hasMx && { failedAt: null }) } });
      }
    }
    for (const part of chunks(answers.filter((a) => !stored.has(a.domain)), 30)) {
      await db.domainCheck.createMany({ data: part.map((a) => ({ ...a, checkedAt })) });
    }
  } catch (err) {
    // Another request may have saved the same domain first; the next lookup fills any gap.
    console.warn('[address-check] could not save the MX cache', err);
  }
}

/** Whether each domain has a mail server; null when it could not be found out. Never throws. */
export async function cachedMxLookupMany(domains: string[]): Promise<Map<string, boolean | null>> {
  const { mxTimeoutMs, mxConcurrency, mxBatchBudgetMs } = LIMITS.ADDRESS;
  const started = Date.now();
  const unique = [...new Set(domains)];
  const { fresh, stored } = await cachedAnswers(unique, started);
  const result = new Map<string, boolean | null>(fresh);
  const queue = unique.filter((d) => !fresh.has(d));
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

  await saveAnswers(learned, stored, new Date(started));
  return result;
}

export async function cachedMxLookup(domain: string): Promise<boolean | null> {
  return (await cachedMxLookupMany([domain])).get(domain) ?? null;
}
