import { db } from '@/lib/db';
import { APP_URL } from '@/lib/config/app';
import { signLink } from '@/lib/email/links';
import { openOutbox, recipientFromContact, type Outbox } from '@/lib/email/outbound';
import { senderAddressMissing } from '@/lib/email/settings';
import { CLEANUP_DEFAULTS } from './limits';
import { sendingStopped } from './sending-stop';

/**
 * Automatic list cleanup (R4.3): a reader who stopped reading gets one "still want these emails?" email.
 * Without the button, an open or a click in graceDays they become DORMANT, and get no marketing until they engage or sign up again.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** Most last-chance emails in one UTC day, so a large cold backlog is spread over weeks. */
export function dailyCap(subscribed: number): number {
  const { share, min, max } = CLEANUP_DEFAULTS.maxPerDay;
  return Math.max(min, Math.min(max, Math.floor(subscribed * share)));
}

const currentCap = async () => dailyCap(await db.contact.count({ where: { status: 'SUBSCRIBED' } }));

export function isCold(
  c: { lastEngagedAt: Date | null; createdAt: Date; campaignsSinceEngaged: number; formSignupAt: Date | null },
  s: { issues: number; days: number },
  now: Date
): boolean {
  // Signing up again counts as engaging: the clock restarts.
  const since = c.lastEngagedAt
    ? Math.max(c.lastEngagedAt.getTime(), c.formSignupAt?.getTime() ?? 0)
    : (c.formSignupAt ?? c.createdAt).getTime();
  const rule = c.lastEngagedAt ? s : CLEANUP_DEFAULTS.neverEngaged;
  return c.campaignsSinceEngaged >= rule.issues && now.getTime() - since >= rule.days * DAY_MS;
}

/** A date column as epoch milliseconds: integer (Prisma on SQLite), ISO text (D1, imports) or a column default. */
export const ms = (column: string) => `(CASE WHEN typeof(${column}) = 'integer' THEN ${column}
  ELSE CAST(round((julianday(${column}) - 2440587.5) * 86400000) AS INTEGER) END)`;

/**
 * Cold contacts not yet asked. `since` is when they last engaged or signed up; the campaigns counted are
 * those delivered to them after it (BroadcastRecipient contactId index). Mirrors isCold.
 */
const COLD_SQL = `
  SELECT * FROM (
    SELECT c.*, (
      SELECT COUNT(*) FROM "BroadcastRecipient" r
      WHERE r."contactId" = c."id" AND r."status" IN ('DELIVERED', 'OPENED', 'CLICKED') AND ${ms('r."createdAt"')} > c."since"
    ) AS "ignored"
    FROM (
      SELECT "id", "engaged", "signup", "created",
        CASE WHEN "engaged" IS NULL THEN COALESCE("signup", "created") ELSE MAX("engaged", COALESCE("signup", 0)) END AS "since"
      FROM (
        SELECT "id", ${ms('"lastEngagedAt"')} AS "engaged", ${ms('"formSignupAt"')} AS "signup", ${ms('"createdAt"')} AS "created"
        FROM "Contact"
        WHERE "status" = 'SUBSCRIBED' AND "emailValidation" <> 'INVALID' AND "lastChanceSentAt" IS NULL
          AND NOT EXISTS (SELECT 1 FROM "Suppression" s WHERE s."email" = "Contact"."email")
      )
    ) AS c
    WHERE c."since" <= CASE WHEN c."engaged" IS NULL THEN ? ELSE ? END
  )
  WHERE "ignored" >= CASE WHEN "engaged" IS NULL THEN ? ELSE ? END
  LIMIT ?`;

interface ColdRow {
  id: string;
  engaged: number | bigint | null;
  signup: number | bigint | null;
  created: number | bigint;
  ignored: number | bigint;
}

const toDate = (value: number | bigint | null) => (value === null ? null : new Date(Number(value)));

type Rule = { issues: number; days: number };

/** The values for COLD_SQL. A limit of -1 means all of them. */
const coldValues = (rule: Rule, now: Date, limit: number) => {
  const never = CLEANUP_DEFAULTS.neverEngaged;
  return [now.getTime() - never.days * DAY_MS, now.getTime() - rule.days * DAY_MS, never.issues, rule.issues, limit];
};

/** For the settings page: how many would be asked now with the saved numbers, and the most asked in a day. */
export async function cleanupPreview(now: Date = new Date()): Promise<{ due: number; perDay: number }> {
  const settings = await db.emailSetting.findUnique({
    where: { id: 'default' },
    select: { cleanupIssues: true, cleanupDays: true },
  });
  const rule = {
    issues: settings?.cleanupIssues ?? CLEANUP_DEFAULTS.issues,
    days: settings?.cleanupDays ?? CLEANUP_DEFAULTS.days,
  };
  const [row] = await db.$queryRawUnsafe<Array<{ due: number | bigint }>>(
    `SELECT COUNT(*) AS "due" FROM (${COLD_SQL})`,
    ...coldValues(rule, now, -1)
  );
  return { due: Number(row.due), perDay: await currentCap() };
}

/** Those who were asked more than graceDays ago and have not engaged or signed up since. */
async function makeDormant(now: Date): Promise<number> {
  const chance = ms('"lastChanceSentAt"');
  return db.$executeRawUnsafe(
    `UPDATE "Contact" SET "status" = 'DORMANT' WHERE "id" IN (
       SELECT "id" FROM "Contact"
       WHERE "lastChanceSentAt" IS NOT NULL AND "status" = 'SUBSCRIBED' AND ${chance} < ?
         AND ("lastEngagedAt" IS NULL OR ${ms('"lastEngagedAt"')} < ${chance})
         AND ("formSignupAt" IS NULL OR ${ms('"formSignupAt"')} < ${chance})
       LIMIT ?
     )`,
    now.getTime() - CLEANUP_DEFAULTS.graceDays * DAY_MS,
    CLEANUP_DEFAULTS.maxPerRun
  );
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function keepUrl(contactId: string): string {
  const url = new URL('/api/keep', APP_URL);
  url.searchParams.set('c', contactId);
  url.searchParams.set('s', signLink('keep', contactId));
  return url.toString();
}

function lastChanceMessage(contactId: string, companyName: string) {
  return {
    subject: `Do you still want emails from ${companyName}?`,
    html: `<div style="max-width: 560px; margin: 0 auto; padding: 32px 24px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #334155;">
  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 24px;">You have not opened our emails for a while. If you still want them, press the button below. If we see no open or click from you in the next ${CLEANUP_DEFAULTS.graceDays} days, we will stop sending them.</p>
  <p style="margin: 0;"><a href="${escapeHtml(keepUrl(contactId))}" style="display: inline-block; background: #8BE600; color: #0B0B0B; font-weight: 700; font-size: 15px; text-decoration: none; padding: 12px 28px; border-radius: 10px;">Yes, keep sending them</a></p>
</div>`,
  };
}

export interface CleanupResult {
  lastChance: number;
  dormant: number;
  /** There is work left for a later run. */
  more: boolean;
}

/** One run: at most maxPerRun contacts, and at most maxSends last-chance emails, within the day's cap. */
export async function runCleanup(
  now: Date,
  outbox: Outbox,
  maxSends: number = CLEANUP_DEFAULTS.maxPerRun
): Promise<CleanupResult> {
  if ((await sendingStopped()).stopped) return { lastChance: 0, dormant: 0, more: true };
  const settings = await db.emailSetting.findUnique({
    where: { id: 'default' },
    select: { cleanupEnabled: true, cleanupIssues: true, cleanupDays: true, cleanupSentToday: true, companyName: true, companyAddress: true, fromName: true, trackOpens: true, trackClicks: true },
  });
  if (!settings?.cleanupEnabled) return { lastChance: 0, dormant: 0, more: false };
  // With tracking off nobody is ever seen to read, so there is no evidence to act on.
  if (!settings.trackOpens && !settings.trackClicks) return { lastChance: 0, dormant: 0, more: false };

  const dormant = await makeDormant(now);
  const moreDormant = dormant >= CLEANUP_DEFAULTS.maxPerRun;

  // It is marketing email, so like a campaign it needs a postal address in its footer.
  if (senderAddressMissing(settings)) return { lastChance: 0, dormant, more: moreDormant };

  const today = dayOf(now);
  const stored = settings.cleanupSentToday;
  const used = stored?.startsWith(`${today}:`) ? Number(stored.slice(today.length + 1)) : 0;
  const cap = await currentCap();
  // The rest wait for later days.
  if (used >= cap) return { lastChance: 0, dormant, more: moreDormant };

  const limit = Math.min(maxSends, CLEANUP_DEFAULTS.maxPerRun - dormant, cap - used);
  if (limit <= 0) return { lastChance: 0, dormant, more: true };

  const rule = { issues: settings.cleanupIssues, days: settings.cleanupDays };
  const rows = await db.$queryRawUnsafe<ColdRow[]>(COLD_SQL, ...coldValues(rule, now, limit));
  const cold = rows.filter((row) =>
    isCold(
      {
        lastEngagedAt: toDate(row.engaged),
        formSignupAt: toDate(row.signup),
        createdAt: toDate(row.created)!,
        campaignsSinceEngaged: Number(row.ignored),
      },
      rule,
      now
    )
  );

  // The batch is counted against the day before it is sent, so a crash or a second tick cannot pass the cap.
  const reserved = `${today}:${used + cold.length}`;
  if (cold.length > 0) {
    const won = await db.emailSetting.updateMany({
      where: { id: 'default', cleanupSentToday: stored },
      data: { cleanupSentToday: reserved },
    });
    if (won.count === 0) return { lastChance: 0, dormant, more: true };
  }

  const companyName = settings.companyName?.trim() || settings.fromName;
  let lastChance = 0;
  let failuresInRow = 0;
  // Contacts left marked as asked: these are what the day's count holds.
  let asked = 0;
  const release = async (id: string) => {
    await db.contact.updateMany({ where: { id }, data: { lastChanceSentAt: null } });
    asked--;
  };
  try {
    for (const { id } of cold) {
      // Claimed before the send, so it can never go twice: if the outcome is unknown it counts as sent.
      const claimed = await db.contact.updateMany({
        where: { id, status: 'SUBSCRIBED', lastChanceSentAt: null },
        data: { lastChanceSentAt: now },
      });
      if (claimed.count === 0) continue;
      asked++;

      try {
        const contact = await db.contact.findUniqueOrThrow({ where: { id } });
        const result = await outbox.deliver(recipientFromContact(contact), lastChanceMessage(id, companyName), {
          kind: 'WORKFLOW',
          workflowId: 'cleanup',
          workflowRunId: id,
        });
        if (result.ok) {
          lastChance++;
          failuresInRow = 0;
          continue;
        }
        if (result.retryable) {
          // Throttled, so not accepted: ask again on a later tick.
          await release(id);
          return { lastChance, dormant, more: true };
        }
        // Definitely not sent: they have not been asked.
        if (result.notSent) await release(id);
        console.error(`Last-chance email to contact ${id} failed:`, result.error);
      } catch (error) {
        // The send itself never throws, so this failed before it.
        console.error(`Last-chance email to contact ${id} failed:`, error);
        await release(id);
      }
      // Stop here for today if the provider keeps failing.
      if (++failuresInRow >= CLEANUP_DEFAULTS.maxFailuresInRow) return { lastChance, dormant, more: false };
    }
  } finally {
    if (asked !== cold.length) {
      await db.emailSetting.updateMany({
        where: { id: 'default', cleanupSentToday: reserved },
        data: { cleanupSentToday: `${today}:${used + asked}` },
      });
    }
  }

  return { lastChance, dormant, more: moreDormant || (rows.length >= limit && used + asked < cap) };
}

/**
 * Called by every scheduler tick. Works from hourUtc, a batch per tick until nothing is left, then
 * records the date so it does no more that day. Null when there was nothing to run.
 */
export async function runDailyCleanup(now: Date, open: () => Promise<Outbox> = openOutbox): Promise<CleanupResult | null> {
  if (now.getUTCHours() < CLEANUP_DEFAULTS.hourUtc) return null;
  const today = dayOf(now);
  const settings = await db.emailSetting.findUnique({ where: { id: 'default' }, select: { cleanupRanOn: true } });
  if (!settings || settings.cleanupRanOn === today) return null;

  // Opened only when there is an email to send.
  let outbox: Outbox | undefined;
  const lazy: Outbox = { deliver: async (...args) => (outbox ??= await open()).deliver(...args) };
  const result = await runCleanup(now, lazy, CLEANUP_DEFAULTS.sendsPerTick);
  if (!result.more) {
    await db.emailSetting.updateMany({ where: { id: 'default' }, data: { cleanupRanOn: today } });
  }
  return result;
}

/**
 * The reader pressed "keep sending". It never brings back someone who unsubscribed, bounced or has not
 * confirmed; false when they are not receiving email for such a reason.
 */
export async function keepSubscribed(contactId: string, now: Date = new Date()): Promise<boolean> {
  await db.contact.updateMany({ where: { id: contactId }, data: { lastChanceSentAt: null, lastEngagedAt: now } });
  const kept = await db.contact.updateMany({
    where: { id: contactId, status: { in: ['SUBSCRIBED', 'DORMANT'] } },
    data: { status: 'SUBSCRIBED' },
  });
  return kept.count > 0;
}
