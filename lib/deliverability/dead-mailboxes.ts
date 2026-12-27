import { db } from '@/lib/db';
import { markBounced } from '@/lib/email/bounces';
import { lookupMxViaDoh } from '@/lib/email/domain-check';
import { isMailDomain } from './address-check';
import { ms } from './cleanup';
import { inboxProviderOf } from './inbox-provider';
import { LIMITS } from './limits';

/**
 * Retires addresses that can no longer take mail (R4.4): a mailbox that stays full, and a domain that
 * has lost its mail server. Someone who unsubscribed keeps that status; their address is still suppressed.
 */

const HOUR_MS = 60 * 60 * 1000;
const RETIRE = ['SUBSCRIBED', 'DORMANT'];
const DOMAIN = `lower(substr("email", instr("email", '@') + 1))`;

/** A lookup's answer: null when DNS gave none. */
type LookupMx = (domain: string) => Promise<boolean | null>;

const freshLookup: LookupMx = (domain) => lookupMxViaDoh(domain, AbortSignal.timeout(LIMITS.ADDRESS.mxTimeoutMs));

// When a full-mailbox bounce was reported. Rows from before softBouncedAt only have the send time.
const FULL_AT = `COALESCE(${ms('l."softBouncedAt"')}, ${ms('l."bouncedAt"')}, ${ms('l."createdAt"')})`;

// Anything showing mail reached the mailbox. openedAt and clickedAt are a person's: scanners are kept apart.
const PROOF = ['deliveredAt', 'openedAt', 'clickedAt'].map((c) => `${ms(`d."${c}"`)} > ${FULL_AT}`).join(' OR ');

/**
 * Addresses with two full-mailbox bounces at least FULL_MAILBOX_DAYS apart and no delivery, open or click
 * since the first. Delivery events are optional, so one bounce and silence proves nothing. Bounces older
 * than SOFT_BOUNCE_WINDOW_DAYS are not counted, nor are those from before the team lifted a bounce
 * suppression (Contact.bouncesClearedAt).
 * Retired addresses are not found again.
 */
const FULL_SQL = `
  SELECT l."toEmail" AS "email" FROM "EmailLog" l
  WHERE l."bounceKind" = 'mailbox_full' AND ${FULL_AT} >= ?
    AND NOT EXISTS (SELECT 1 FROM "Suppression" s WHERE s."email" = l."toEmail" AND s."reason" IN ('BOUNCED', 'COMPLAINT'))
    AND NOT EXISTS (SELECT 1 FROM "Contact" c WHERE c."email" = l."toEmail" AND ${FULL_AT} <= ${ms('c."bouncesClearedAt"')})
    AND NOT EXISTS (SELECT 1 FROM "EmailLog" d WHERE d."toEmail" = l."toEmail" AND (${PROOF}))
  GROUP BY l."toEmail"
  HAVING MAX(${FULL_AT}) - MIN(${FULL_AT}) >= ?
  LIMIT ?`;

/** At most sweepPerRun addresses. Returns how many were retired. */
export async function sweepFullMailboxes(now: Date): Promise<number> {
  const rows = await db.$queryRawUnsafe<Array<{ email: string }>>(
    FULL_SQL,
    now.getTime() - LIMITS.SOFT_BOUNCE_WINDOW_DAYS * 24 * HOUR_MS,
    LIMITS.FULL_MAILBOX_DAYS * 24 * HOUR_MS,
    LIMITS.DEAD.sweepPerRun
  );
  for (const { email } of rows) await markBounced(email, RETIRE);
  return rows.length;
}

/** Domains with subscribers not yet checked since `?`, longest unchecked (or never checked) first. */
const DUE_SQL = `
  SELECT d."domain" AS "domain" FROM (
    SELECT DISTINCT ${DOMAIN} AS "domain" FROM "Contact" WHERE "status" = 'SUBSCRIBED' AND instr("email", '@') > 0
  ) d
  LEFT JOIN "DomainCheck" k ON k."domain" = d."domain"
  WHERE k."domain" IS NULL OR ${ms('k."checkedAt"')} < ?
  ORDER BY k."domain" IS NOT NULL, ${ms('k."checkedAt"')}, d."domain"`;

// D1 allows 100 bound values per query.
const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/** Written through Prisma so dates keep its format; grouped to stay within D1's query limit. */
async function saveChecks(
  domains: string[],
  stored: Set<string>,
  data: { checkedAt: Date; hasMx: boolean | null; failedAt?: Date | null }
): Promise<void> {
  for (const part of chunks(domains.filter((d) => stored.has(d)), 90)) {
    await db.domainCheck.updateMany({ where: { domain: { in: part } }, data });
  }
  for (const part of chunks(domains.filter((d) => !stored.has(d)), 20)) {
    await db.domainCheck.createMany({ data: part.map((domain) => ({ domain, ...data })) });
  }
}

/** Marks domains as looked at, leaving what is known about them, so the next run moves on to others. */
async function bumpCheckedAt(domains: string[], checkedAt: Date): Promise<void> {
  const stored = new Set<string>();
  for (const part of chunks(domains, 90)) {
    const found = await db.domainCheck.findMany({ where: { domain: { in: part } }, select: { domain: true } });
    for (const row of found) stored.add(row.domain);
    await db.domainCheck.updateMany({ where: { domain: { in: part } }, data: { checkedAt } });
  }
  for (const part of chunks(domains.filter((d) => !stored.has(d)), 30)) {
    await db.domainCheck.createMany({ data: part.map((domain) => ({ domain, checkedAt })) });
  }
}

async function retireDomain(domain: string): Promise<void> {
  const rows = await db.$queryRawUnsafe<Array<{ email: string }>>(
    `SELECT "email" FROM "Contact" WHERE ${DOMAIN} = ? AND "status" <> 'BOUNCED'`,
    domain
  );
  for (const { email } of rows) await markBounced(email, RETIRE);
}

export interface RecheckResult {
  checked: number;
  dead: number;
  aborted: boolean;
}

/**
 * Looks up the mail server of up to domainsPerRun domains not checked since `since`. A domain is retired
 * on its second failure at least failureGapHours after the first. A lookup error says nothing about the
 * domain. When too many lookups fail or error, the trouble is taken to be ours: nothing is judged or retired.
 */
export async function recheckDomains(now: Date, lookupMx: LookupMx = freshLookup, since: Date = now): Promise<RecheckResult> {
  const { domainsPerRun, failureGapHours, abortShare } = LIMITS.DEAD;
  const due = await db.$queryRawUnsafe<Array<{ domain: string }>>(DUE_SQL, since.getTime());
  // A malformed or non-ASCII domain can answer "no such domain" though mail to it works, so it is never
  // judged. Filtered before the cap, or such domains would stay due and fill every batch.
  const domains = due
    .map((row) => row.domain)
    .filter(isMailDomain)
    .slice(0, domainsPerRun);

  const answers = new Map<string, boolean | null>();
  const queue = [...domains];
  const worker = async () => {
    for (let domain = queue.pop(); domain !== undefined; domain = queue.pop()) {
      answers.set(domain, await lookupMx(domain).catch(() => null));
    }
  };
  await Promise.all(Array.from({ length: Math.min(LIMITS.ADDRESS.mxConcurrency, domains.length) }, worker));

  const answered = (value: boolean | null) => domains.filter((d) => answers.get(d) === value);
  const up = answered(true);
  const down = answered(false);
  const errors = answered(null);
  const allowed = domains.length * abortShare;
  if (down.length > allowed || errors.length > allowed) {
    console.warn(
      `[dead-mailboxes] domain recheck aborted: ${down.length} without mail and ${errors.length} errors of ${domains.length}`
    );
    await bumpCheckedAt(domains, now);
    return { checked: domains.length, dead: 0, aborted: true };
  }

  const rows = new Map<string, { failedAt: Date | null }>();
  for (const part of chunks(domains, 90)) {
    const found = await db.domainCheck.findMany({ where: { domain: { in: part } }, select: { domain: true, failedAt: true } });
    for (const row of found) rows.set(row.domain, row);
  }
  const stored = new Set(rows.keys());

  // A big provider's domain never loses its mail server: a "no" for one is a DNS fault.
  const big = (domain: string) => inboxProviderOf(`x@${domain}`) !== 'other';
  const failing = down.filter((d) => !big(d));
  const first = failing.filter((d) => !rows.get(d)?.failedAt);
  const again = failing.filter((d) => rows.get(d)?.failedAt);
  const dead = again.filter((d) => now.getTime() - rows.get(d)!.failedAt!.getTime() >= failureGapHours * HOUR_MS);

  // Contacts first: if this stops part way, the domain is still due and is finished on a later tick.
  for (const domain of dead) await retireDomain(domain);

  await saveChecks(up, stored, { checkedAt: now, hasMx: true, failedAt: null });
  await saveChecks(first, stored, { checkedAt: now, hasMx: false, failedAt: now });
  await saveChecks(again, stored, { checkedAt: now, hasMx: false });
  await saveChecks(down.filter(big), stored, { checkedAt: now, hasMx: null });
  await saveChecks(errors, stored, { checkedAt: now, hasMx: null });

  return { checked: domains.length, dead: dead.length, aborted: false };
}

const settingsDates = () =>
  db.emailSetting.findUnique({ where: { id: 'default' }, select: { fullMailboxSweptOn: true, domainsRecheckedOn: true } });

/** Called by every tick: a batch per tick until nothing is left, then no more that day. Null when not run. */
export async function runDailySweep(now: Date): Promise<number | null> {
  const today = now.toISOString().slice(0, 10);
  const settings = await settingsDates();
  if (!settings || settings.fullMailboxSweptOn === today) return null;

  const retired = await sweepFullMailboxes(now);
  if (retired < LIMITS.DEAD.sweepPerRun) {
    await db.emailSetting.updateMany({ where: { id: 'default' }, data: { fullMailboxSweptOn: today } });
  }
  return retired;
}

/**
 * Called by every tick: on Sundays from recheckHourUtc, a batch per tick until every domain is checked
 * or a batch aborts, then no more until next week. Null when not run.
 */
export async function runWeeklyRecheck(now: Date, lookupMx: LookupMx = freshLookup): Promise<RecheckResult | null> {
  const { recheckDay, recheckHourUtc, domainsPerRun } = LIMITS.DEAD;
  if (now.getUTCDay() !== recheckDay || now.getUTCHours() < recheckHourUtc) return null;
  const today = now.toISOString().slice(0, 10);
  const settings = await settingsDates();
  if (!settings || settings.domainsRecheckedOn === today) return null;

  const since = new Date(`${today}T00:00:00.000Z`);
  since.setUTCHours(recheckHourUtc);
  const result = await recheckDomains(now, lookupMx, since);
  if (result.aborted || result.checked < domainsPerRun) {
    await db.emailSetting.updateMany({ where: { id: 'default' }, data: { domainsRecheckedOn: today } });
  }
  return result;
}
