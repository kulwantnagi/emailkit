import type { Broadcast, Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { getEmailSettings } from '@/lib/email/delivery';
import { openOutbox, recipientFromContact, type Outbox } from '@/lib/email/outbound';
import { checkCampaignHealth } from '@/lib/deliverability/campaign-guard';
import { sendingStopped } from '@/lib/deliverability/sending-stop';
import { planBatch, sesLimitsFrom, DEFAULT_BATCH_SIZE as PACE_DEFAULT, type BatchPlan } from '@/lib/deliverability/pace';
import { getSesAccount } from '@/lib/email/ses-account';
import { MAX_ATTEMPTS, RETRY_DELAYS_MIN } from '@/lib/deliverability/transient';
import { suppressedAmong } from '@/lib/contacts/suppression';
import { audienceWhere, AudienceError, SENDABLE_CONTACT, type AudienceDefinition } from '@/lib/segments/audience';

/**
 * Campaign queue: sends a campaign in batches instead of inside one web request.
 *
 * A campaign in SENDING is worked through a batch at a time, by the request that
 * queued it (first batch) and then by the one-minute tick. Progress is the recipient
 * rows themselves: contacts are taken in id order and the last recipient row marks
 * where to carry on, so a crash or a platform limit never restarts or double-sends.
 */

export const DEFAULT_BATCH_SIZE = PACE_DEFAULT;
const LOCK_MS = 5 * 60 * 1000;
/** Inside a page, re-prove ownership (and extend the lock) before a send once this long has passed. */
const RENEW_AFTER_MS = 60 * 1000;
const CONTACT_FIELDS = { id: true, email: true, firstName: true, lastName: true, phone: true, customFields: true } as const;

type ContactForSend = Prisma.ContactGetPayload<{ select: typeof CONTACT_FIELDS }>;

export interface BatchBudget {
  /** Emails this run may still send. Reduced as it goes. */
  remaining: number;
  /** Stop starting new sends after this time (ms since epoch). */
  deadline: number;
  /** Time from one send's start to the next, to stay under the provider's send rate. Default 0. */
  spacingMs?: number;
}

export interface BatchOptions {
  /** Replaces the real wait; tests pass one so they don't sit still. */
  sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface BatchResult {
  sent: number;
  failed: number;
  finished: boolean;
}

export function audienceOf(broadcast: Pick<Broadcast, 'audienceType' | 'targetTags' | 'segmentId' | 'filterConfig'>): AudienceDefinition {
  let targetTags: string[] = [];
  try {
    const parsed = JSON.parse(broadcast.targetTags || '[]');
    if (Array.isArray(parsed)) targetTags = parsed;
  } catch {
    // an unreadable tag list means no tags
  }
  return {
    audienceType: broadcast.audienceType,
    targetTags,
    segmentId: broadcast.segmentId,
    filterConfig: (broadcast.filterConfig as Record<string, any>) || null,
  };
}

/** Who a "resend to unopens" goes to: delivered the original, never opened it, still subscribed. */
export function unopenedWhere(parentBroadcastId: string): Prisma.ContactWhereInput {
  return {
    ...SENDABLE_CONTACT,
    broadcastRecipients: {
      some: { broadcastId: parentBroadcastId, openedAt: null, status: { in: ['DELIVERED'] } },
    },
  };
}

async function recipientsWhere(broadcast: Broadcast): Promise<Prisma.ContactWhereInput> {
  if (broadcast.isResend && broadcast.resendParentId) return unopenedWhere(broadcast.resendParentId);
  return audienceWhere(audienceOf(broadcast));
}

/**
 * How big this tick's batch is, and how long to wait between sends. Reads the settings, and the
 * SES account only when the size is Automatic on SES. `windowSeconds` is how long the caller will send for.
 */
export async function planCampaignBatch(windowSeconds = 40): Promise<BatchPlan> {
  const settings = await getEmailSettings();
  const configured = Number(settings.sendBatchSize);
  const automatic = settings.provider === 'SES' && !(configured >= 1);
  const ses = automatic
    ? sesLimitsFrom(
        await getSesAccount({
          accessKeyId: settings.sesAccessKeyId || '',
          secretAccessKey: settings.sesSecretAccessKey || '',
          region: settings.sesRegion || '',
          configurationSet: settings.sesConfigurationSet,
        })
      )
    : undefined;
  return planBatch({ configured, provider: settings.provider, ses, windowSeconds });
}

export async function configuredBatchSize(): Promise<number> {
  return (await planCampaignBatch()).size;
}

async function finish(broadcast: Broadcast, status: 'SENT' | 'FAILED', extra: Prisma.BroadcastUpdateInput = {}) {
  await db.broadcast.update({
    where: { id: broadcast.id },
    data: { status, sentAt: new Date(), lockedUntil: null, ...extra },
  });
}

/**
 * Sends the next batch of one campaign. Safe to call from anywhere: only one caller
 * at a time gets the campaign's lock, the rest return without doing anything.
 */
export async function processCampaign(
  broadcastId: string,
  budget: BatchBudget,
  outboxArg?: Outbox,
  options: BatchOptions = {}
): Promise<BatchResult> {
  const idle: BatchResult = { sent: 0, failed: 0, finished: false };
  if (budget.remaining <= 0) return idle;

  const now = new Date();
  // The exact lock value this run wrote. It owns the campaign only while the row still holds it.
  let lock = new Date(now.getTime() + LOCK_MS);
  let renewedAt = now.getTime();
  // Set when this run no longer owns the campaign: nothing more may go out from it.
  let lost = false;
  const claimed = await db.broadcast.updateMany({
    where: { id: broadcastId, status: 'SENDING', OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] },
    data: { lockedUntil: lock },
  });
  if (claimed.count === 0) return idle;

  /**
   * Proves this run still owns the campaign, and extends the lock. False when the campaign was
   * paused or cancelled, or when the lock lapsed and another run claimed it: stop at once, because
   * two runs sending from overlapping positions would send the same email twice.
   */
  const stillOwned = async (): Promise<boolean> => {
    const next = new Date(Date.now() + LOCK_MS);
    const renewed = await db.broadcast.updateMany({
      where: { id: broadcastId, status: 'SENDING', lockedUntil: lock },
      data: { lockedUntil: next },
    });
    if (renewed.count === 0) {
      lost = true;
      return false;
    }
    lock = next;
    renewedAt = Date.now();
    return true;
  };

  const broadcast = await db.broadcast.findUnique({ where: { id: broadcastId } });
  if (!broadcast) return idle;

  let where: Prisma.ContactWhereInput;
  try {
    where = await recipientsWhere(broadcast);
  } catch (error) {
    if (error instanceof AudienceError) {
      await finish(broadcast, 'FAILED');
      return { sent: 0, failed: 0, finished: true };
    }
    await db.broadcast.updateMany({ where: { id: broadcastId, lockedUntil: lock }, data: { lockedUntil: null } });
    throw error;
  }

  const outbox = outboxArg ?? (await openOutbox());
  const message = {
    subject: broadcast.subject,
    html: broadcast.htmlContent,
    previewText: broadcast.previewText,
    fromName: broadcast.senderName,
    fromEmail: broadcast.senderEmail,
  };
  let sent = 0;
  let failed = 0;
  let finished = false;

  // Set when the provider throttled a send: the rest of this run waits for a later tick.
  let throttled = false;

  const sleep = options.sleep ?? realSleep;
  const spacingMs = budget.spacingMs ?? 0;
  // When the previous send started (ms), or null before the first.
  let lastSendAt: number | null = null;

  /**
   * Whether the next send may start. Waits out what is left of the spacing since the previous send
   * started (the send's own time counts), and says no when that wait would run past the deadline.
   * No wait comes before the first send or after the last. Once a minute has passed since the lock
   * was last renewed it proves ownership again, so a slow provider can never let the lock lapse
   * while this run keeps sending.
   */
  const pace = async (): Promise<boolean> => {
    if (throttled || lost || budget.remaining <= 0 || Date.now() >= budget.deadline) return false;
    if (lastSendAt !== null && spacingMs > 0) {
      const wait = Math.max(0, spacingMs - (Date.now() - lastSendAt));
      if (wait > 0) {
        if (Date.now() + wait >= budget.deadline) return false;
        await sleep(wait);
      }
    }
    if (Date.now() - renewedAt > RENEW_AFTER_MS && !(await stillOwned())) return false;
    return true;
  };

  const deliverTo = async (recipientId: string, contact: Parameters<typeof recipientFromContact>[0], attempts = 0) => {
    lastSendAt = Date.now();
    const result = await outbox.deliver(recipientFromContact(contact), message, {
      kind: 'CAMPAIGN',
      broadcastRecipientId: recipientId,
      broadcastId,
    });
    budget.remaining--;
    if (result.ok) {
      sent++;
      await db.broadcastRecipient.update({
        where: { id: recipientId },
        data: { status: 'DELIVERED', deliveredAt: new Date() },
      });
      return;
    }
    const error = (result.error || 'Delivery failed').slice(0, 500);
    if (result.retryable && attempts + 1 < MAX_ATTEMPTS) {
      // Not accepted, only slowed down: try again later, and stop hammering the provider now.
      throttled = true;
      await db.broadcastRecipient.update({
        where: { id: recipientId },
        data: {
          status: 'RETRY',
          error,
          attempts: attempts + 1,
          nextAttemptAt: new Date(Date.now() + RETRY_DELAYS_MIN[attempts] * 60_000),
        },
      });
      return;
    }
    failed++;
    await db.broadcastRecipient.update({ where: { id: recipientId }, data: { status: 'FAILED', error } });
  };

  /** Of these contacts, the ones that may still be emailed: subscribed, not invalid, not suppressed. */
  const sendableAmong = async (contactIds: Array<string | null>): Promise<Map<string, ContactForSend>> => {
    const ids = contactIds.filter((id): id is string => Boolean(id));
    if (ids.length === 0) return new Map();
    const found = await db.contact.findMany({ where: { AND: [SENDABLE_CONTACT, { id: { in: ids } }] }, select: CONTACT_FIELDS });
    const suppressed = await suppressedAmong(found.map((c) => c.email));
    return new Map(found.filter((c) => !suppressed.has(c.email.trim().toLowerCase())).map((c) => [c.id, c]));
  };

  /** Sends the RETRY rows that have come due, unless the contact is no longer sendable. */
  const sendDueRetries = async () => {
    const due = await db.broadcastRecipient.findMany({
      where: { broadcastId, status: 'RETRY', nextAttemptAt: { lte: new Date() } },
      orderBy: { nextAttemptAt: 'asc' },
      take: Math.min(25, budget.remaining),
      select: { id: true, attempts: true, contactId: true, email: true },
    });
    if (due.length === 0) return;

    // Same gate as before each page: a campaign past its limits pauses here, and nothing more goes out.
    await checkCampaignHealth(broadcastId);
    if (!(await stillOwned())) return;

    // The contact may have unsubscribed, bounced or been suppressed since the first attempt.
    const byId = await sendableAmong(due.map((r) => r.contactId));

    for (const retry of due) {
      if (throttled || budget.remaining <= 0 || Date.now() >= budget.deadline) break;
      const contact = retry.contactId ? byId.get(retry.contactId) : undefined;
      if (!contact) {
        failed++;
        await db.broadcastRecipient.update({
          where: { id: retry.id },
          data: { status: 'FAILED', error: 'No longer subscribed when retried' },
        });
        continue;
      }
      if (!(await pace())) break;
      // Out of RETRY before it goes out: if this run dies mid-send, the stranded-row rule finds the
      // email log and fails the row instead of sending it again.
      await db.broadcastRecipient.update({ where: { id: retry.id }, data: { status: 'PENDING' } });
      await deliverTo(retry.id, contact, retry.attempts);
    }
  };

  try {
    if (!(await stillOwned())) return idle;

    // 1. Recipients left half-done by an interrupted run.
    const stranded = await db.broadcastRecipient.findMany({
      where: { broadcastId, status: 'PENDING' },
      include: { contact: { select: CONTACT_FIELDS } },
      take: 25,
    });
    const strandedSendable = await sendableAmong(stranded.map((r) => r.contactId));
    for (const row of stranded) {
      if (lost) break;
      const attempted = await db.emailLog.findFirst({
        where: { origin: 'CAMPAIGN', originId: row.id },
        select: { id: true },
      });
      if (attempted || !row.contact) {
        // It may already have gone out; sending again risks a duplicate.
        failed++;
        await db.broadcastRecipient.update({
          where: { id: row.id },
          data: { status: 'FAILED', error: 'Interrupted while sending; delivery could not be confirmed.' },
        });
      } else if (!strandedSendable.has(row.contact.id)) {
        // Unsubscribed, bounced or suppressed since the interrupted run.
        failed++;
        await db.broadcastRecipient.update({
          where: { id: row.id },
          data: { status: 'FAILED', error: 'No longer subscribed when resumed' },
        });
      } else if (await pace()) {
        await deliverTo(row.id, strandedSendable.get(row.contact.id)!);
      }
    }

    // 1b. Sends the provider throttled earlier, now due again.
    if (!throttled && budget.remaining > 0 && (await stillOwned())) await sendDueRetries();

    // 2. Carry on from the last contact this campaign reached.
    const last = await db.broadcastRecipient.findFirst({
      where: { broadcastId, contactId: { not: null } },
      orderBy: { contactId: 'desc' },
      select: { contactId: true },
    });
    let cursor = last?.contactId ?? null;

    while (!throttled && !lost && budget.remaining > 0 && Date.now() < budget.deadline) {
      // Before every page: a campaign past its bounce, complaint or unsubscribe limit pauses here
      // (or was paused or cancelled by someone else meanwhile), and nothing more goes out.
      await checkCampaignHealth(broadcastId);
      if (!(await stillOwned())) break;

      const take = Math.min(budget.remaining, 25);
      const contacts = await db.contact.findMany({
        where: cursor ? { AND: [where, { id: { gt: cursor } }] } : where,
        orderBy: { id: 'asc' },
        take,
        select: CONTACT_FIELDS,
      });

      // Set when this page stops before its last contact: then it is not the end of the list yet.
      let cutShort = false;
      for (const contact of contacts) {
        if (!(await pace())) {
          cutShort = true;
          break;
        }
        const row = await db.broadcastRecipient.create({
          data: {
            broadcastId,
            contactId: contact.id,
            email: contact.email,
            name: contact.firstName ? `${contact.firstName} ${contact.lastName || ''}`.trim() : null,
            status: 'PENDING',
          },
          select: { id: true },
        });
        cursor = contact.id;
        await deliverTo(row.id, contact);
      }

      if (cutShort) break;
      if (contacts.length < take) {
        // The whole short page went out: the list is done. Sends waiting for their retry keep the
        // campaign open; the tick picks them up when due.
        finished = !throttled && !lost && (await db.broadcastRecipient.count({ where: { broadcastId, status: 'RETRY' } })) === 0;
        break;
      }
    }
  } finally {
    const counters = { deliveredCount: { increment: sent }, failedCount: { increment: failed } };
    if (finished) {
      const totals = await db.broadcast.findUnique({
        where: { id: broadcastId },
        select: { deliveredCount: true, failedCount: true, status: true },
      });
      const delivered = (totals?.deliveredCount ?? 0) + sent;
      const failures = (totals?.failedCount ?? 0) + failed;
      // A campaign cancelled mid-batch stays cancelled.
      const status = totals?.status === 'SENDING' ? (delivered > 0 ? 'SENT' : 'FAILED') : totals?.status;
      await db.broadcast.update({
        where: { id: broadcastId },
        data: { ...counters, status, sentAt: new Date(), recipientsCount: delivered + failures },
      });
    } else {
      await db.broadcast.update({ where: { id: broadcastId }, data: counters });
    }
    // Release the lock only if it is still ours: another run may hold it by now.
    await db.broadcast.updateMany({ where: { id: broadcastId, lockedUntil: lock }, data: { lockedUntil: null } });
  }

  return { sent, failed, finished };
}

/** The tick's share of the work: start campaigns whose time has come, then send batches. */
export async function processDueCampaigns(now: Date = new Date(), maxMs = 40_000) {
  // While sending is stopped nothing starts or continues; scheduled and sending campaigns wait.
  if ((await sendingStopped()).stopped) return { started: 0, campaigns: 0, sent: 0, failed: 0 };

  const started = await db.broadcast.updateMany({
    where: { status: 'SCHEDULED', scheduledAt: { lte: now } },
    data: { status: 'SENDING' },
  });

  const sending = await db.broadcast.findMany({
    where: { status: 'SENDING' },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
    take: 10,
  });
  if (sending.length === 0) return { started: started.count, campaigns: 0, sent: 0, failed: 0 };

  const plan = await planCampaignBatch(maxMs / 1000);
  if (plan.size <= 0) {
    // e.g. the SES daily quota is used up: campaigns stay SENDING and carry on once it frees up.
    if (plan.reason) console.warn(`Campaigns held: ${plan.reason}`);
    return { started: started.count, campaigns: sending.length, sent: 0, failed: 0, held: plan.reason };
  }
  const budget: BatchBudget = { remaining: plan.size, deadline: Date.now() + maxMs, spacingMs: plan.spacingMs };
  const outbox = await openOutbox();
  let sent = 0;
  let failed = 0;
  for (const { id } of sending) {
    if (budget.remaining <= 0 || Date.now() >= budget.deadline) break;
    try {
      const result = await processCampaign(id, budget, outbox);
      sent += result.sent;
      failed += result.failed;
    } catch (error) {
      console.error(`Campaign batch failed [${id}]:`, error);
    }
  }
  return { started: started.count, campaigns: sending.length, sent, failed };
}

/** Parses the "send at" a composer submits. Null means "now"; throws on a time that is not usable. */
export function parseScheduledAt(value: unknown, now: Date = new Date()): Date | null {
  if (value === undefined || value === null || value === '') return null;
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) throw new AudienceError('The scheduled time is not a valid date.');
  if (date.getTime() <= now.getTime() + 30_000) return null; // already due: send now
  if (date.getTime() > now.getTime() + 366 * 24 * 60 * 60 * 1000) {
    throw new AudienceError('Campaigns can be scheduled up to one year ahead.');
  }
  return date;
}
