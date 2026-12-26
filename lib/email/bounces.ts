import { db } from '@/lib/db';
import { LIMITS } from '@/lib/deliverability/limits';
import { suppress } from '@/lib/contacts/suppression';
import { checkCampaignHealthQuietly } from '@/lib/deliverability/campaign-guard';
import { checkBlocklist } from '@/lib/deliverability/blocklist';
import { checkSignupBounces } from '@/lib/deliverability/signup-health';
import { bounceKindValue, hasMailboxGoneSignal } from '@/lib/deliverability/bounce-reasons';

/**
 * Bounce and spam-complaint handling: turns what Brevo, Amazon SES (via SNS) and
 * Resend report into one shape, then updates the contact, the suppression list
 * and the email it relates to.
 */

export type DeliveryEventKind = 'delivered' | 'deferred' | 'rejected' | 'hard_bounce' | 'soft_bounce' | 'complaint';

export interface DeliveryEvent {
  email: string;
  kind: DeliveryEventKind;
  reason: string;
  messageId?: string;
  at?: string;
  /** Amazon SES only: "<bounceType>/<bounceSubType>", e.g. "Permanent/NoEmail". */
  subtype?: string;
}

/** The old names, kept so nothing else breaks. */
export type DeliveryProblemKind = DeliveryEventKind;
export type DeliveryProblem = DeliveryEvent;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const address = (value: unknown): string => text(value).toLowerCase();

/** Brevo transactional webhook. https://developers.brevo.com/docs/transactional-webhooks */
export function parseBrevoEvent(body: any): DeliveryEvent[] {
  const events = Array.isArray(body) ? body : [body];
  const problems: DeliveryEvent[] = [];
  for (const event of events) {
    const email = address(event?.email);
    if (!email) continue;
    const name = text(event?.event).toLowerCase();
    const kind: DeliveryEventKind | null =
      name === 'hard_bounce' || name === 'invalid_email' || name === 'blocked'
        ? 'hard_bounce'
        : name === 'soft_bounce'
          ? 'soft_bounce'
          : name === 'spam' || name === 'complaint'
            ? 'complaint'
            : name === 'delivered'
              ? 'delivered'
              : name === 'deferred'
                ? 'deferred'
                : null;
    if (!kind) continue;
    problems.push({
      email,
      kind,
      reason: text(event?.reason) || name,
      messageId: text(event?.['message-id']) || undefined,
    });
  }
  return problems;
}

/** The SES event carried inside an SNS notification (classic notifications and event publishing). */
export function parseSesEvent(message: any): DeliveryEvent[] {
  const type = text(message?.notificationType || message?.eventType).toLowerCase();
  const messageId = text(message?.mail?.messageId) || undefined;
  const destinations = (): string[] =>
    (Array.isArray(message?.mail?.destination) ? message.mail.destination : []).map(address).filter(Boolean);

  if (type === 'bounce') {
    const bounceType = text(message?.bounce?.bounceType);
    const bounceSubType = text(message?.bounce?.bounceSubType);
    const permanent = bounceType.toLowerCase() === 'permanent';
    const subtype = bounceType && bounceSubType ? `${bounceType}/${bounceSubType}` : undefined;
    return (message?.bounce?.bouncedRecipients || [])
      .map((r: any) => ({
        email: address(r?.emailAddress),
        kind: (permanent ? 'hard_bounce' : 'soft_bounce') as DeliveryEventKind,
        reason: text(r?.diagnosticCode) || bounceSubType || 'Bounced',
        messageId,
        ...(subtype ? { subtype } : {}),
      }))
      .filter((p: DeliveryEvent) => p.email);
  }
  if (type === 'complaint') {
    return (message?.complaint?.complainedRecipients || [])
      .map((r: any) => ({
        email: address(r?.emailAddress),
        kind: 'complaint' as DeliveryEventKind,
        reason: text(message?.complaint?.complaintFeedbackType) || 'Marked as spam',
        messageId,
      }))
      .filter((p: DeliveryEvent) => p.email);
  }
  if (type === 'delivery') {
    const at = text(message?.delivery?.timestamp) || undefined;
    const recipients: unknown[] = message?.delivery?.recipients?.length ? message.delivery.recipients : destinations();
    return recipients
      .map((r) => ({ email: address(r), kind: 'delivered' as DeliveryEventKind, reason: 'Delivered', messageId, at }))
      .filter((p) => p.email);
  }
  if (type === 'deliverydelay') {
    const delay = text(message?.deliveryDelay?.delayType) || 'Delayed';
    return (message?.deliveryDelay?.delayedRecipients || [])
      .map((r: any) => ({
        email: address(r?.emailAddress),
        kind: 'deferred' as DeliveryEventKind,
        reason: [delay, text(r?.diagnosticCode)].filter(Boolean).join(': '),
        messageId,
      }))
      .filter((p: DeliveryEvent) => p.email);
  }
  if (type === 'reject' || type === 'rendering failure' || type === 'renderingfailure') {
    const reason =
      text(message?.reject?.reason) || text(message?.failure?.errorMessage) || (type === 'reject' ? 'Rejected' : 'Rendering failed');
    return destinations().map((email) => ({ email, kind: 'rejected' as DeliveryEventKind, reason, messageId }));
  }
  return [];
}

/** Resend webhook. https://resend.com/docs/dashboard/webhooks/event-types */
export function parseResendEvent(body: any): DeliveryEvent[] {
  const type = text(body?.type).toLowerCase();
  const kind: DeliveryEventKind | null =
    type === 'email.bounced'
      ? 'hard_bounce'
      : type === 'email.complained'
        ? 'complaint'
        : type === 'email.delivered'
          ? 'delivered'
          : type === 'email.delivery_delayed'
            ? 'deferred'
            : null;
  if (!kind) return [];
  const to = body?.data?.to;
  const recipients: unknown[] = Array.isArray(to) ? to : [to];
  return recipients
    .map((value) => ({
      email: address(value),
      kind,
      reason:
        text(body?.data?.bounce?.message) ||
        (kind === 'complaint' ? 'Marked as spam' : kind === 'delivered' ? 'Delivered' : kind === 'deferred' ? 'Delayed' : 'Bounced'),
      messageId: text(body?.data?.email_id) || undefined,
    }))
    .filter((p) => p.email);
}

/**
 * SES bounce subtypes that say the address itself cannot take mail (no mailbox, or on SES's own
 * suppression list): always a hard bounce that suppresses, never a refusal, whatever the text says.
 * https://docs.aws.amazon.com/ses/latest/dg/notification-contents.html#bounce-types
 */
const SES_ADDRESS_GONE = /^permanent\/(noemail|suppressed|onaccountsuppressionlist)$/i;

/** Only genuine Amazon SNS addresses are ever fetched to confirm a subscription. */
export function isSnsUrl(value: unknown): boolean {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/.test(url.hostname);
  } catch {
    return false;
  }
}

/** Different emails that must soft-bounce, within the window, before the address is given up on. */
export const SOFT_BOUNCE_LIMIT = 3;
export const SOFT_BOUNCE_WINDOW_DAYS = LIMITS.SOFT_BOUNCE_WINDOW_DAYS;
const SOFT_BOUNCE_NOTE = 'Soft bounce';

export function softBounceLimitReached(recentSoftBounces: number): boolean {
  return recentSoftBounces >= SOFT_BOUNCE_LIMIT;
}

/**
 * The contact stops receiving email and the address joins the suppression list.
 * `from` limits which statuses become BOUNCED; the address is suppressed whatever the status.
 */
export async function markBounced(email: string, from?: string[]): Promise<void> {
  const status = from ? { in: from } : { not: 'BOUNCED' };
  await db.contact.updateMany({ where: { email, status }, data: { status: 'BOUNCED' } });
  await suppress(email, 'BOUNCED');
}

/**
 * Delivered, delayed and rejected events only touch the email they are about, found by the provider's
 * message id. Webhooks also arrive for mail EmailKit did not log (transactional), so no match is a no-op.
 * None of these count as a bounce or a complaint, and none touch the contact, the suppression list or a campaign.
 */
async function recordProgress(event: DeliveryEvent): Promise<void> {
  if (!event.messageId) return;
  const log = await db.emailLog.findFirst({
    where: { messageId: event.messageId, toEmail: event.email },
    select: { id: true },
  });
  if (!log) return;

  if (event.kind === 'delivered') {
    const when = event.at ? new Date(event.at) : new Date();
    await db.emailLog.updateMany({
      where: { id: log.id, deliveredAt: null },
      data: { deliveredAt: Number.isNaN(when.getTime()) ? new Date() : when },
    });
  } else if (event.kind === 'deferred') {
    await db.emailLog.update({
      where: { id: log.id },
      data: { deferredCount: { increment: 1 }, lastDeferralAt: new Date(), lastDeferral: event.reason.slice(0, 500) },
    });
  } else {
    // Never accepted by the provider. A bounce already recorded stays a bounce.
    await db.emailLog.updateMany({
      where: { id: log.id, bouncedAt: null },
      data: { status: 'FAILED', error: `Rejected: ${event.reason}`.slice(0, 500) },
    });
  }
}

/** Spam refusals of one address, within SOFT_BOUNCE_WINDOW_DAYS, after which it is retired. */
export const REFUSAL_LIMIT = SOFT_BOUNCE_LIMIT;
const RETIRED_NOTE = `Address retired after ${REFUSAL_LIMIT} spam refusals in ${SOFT_BOUNCE_WINDOW_DAYS} days`;

/**
 * A refusal (refused as unsolicited, or because a blocklist names our sending server) is recorded on the
 * email only: BOUNCED with refusedAt. The contact, the suppression list, the recipient row and the
 * campaign's bounce count are left alone. The campaign's health is still checked, because refusals count
 * toward the pause level. False when the email already had a bounce recorded.
 *
 * Only spam refusals (bounceKind 'unsolicited') count toward retiring the address: after REFUSAL_LIMIT of
 * them within the window it is retired like one that keeps soft-bouncing, and the email says why.
 * A blocklist refusal is about our sending server, never the address, so it never counts.
 */
async function recordRefusal(
  email: string,
  log: { id: string; origin: string | null; originId: string | null },
  note: string,
  bounceKind: string | undefined
): Promise<boolean> {
  const now = new Date();
  const claimed = await db.emailLog.updateMany({
    where: { id: log.id, bouncedAt: null },
    data: { bouncedAt: now, refusedAt: now, status: 'BOUNCED', error: note, bounceKind },
  });
  if (claimed.count === 0) return false;
  if (bounceKind === 'unsolicited') {
    const refusals = await db.emailLog.count({
      where: {
        toEmail: email,
        refusedAt: { not: null },
        bounceKind: 'unsolicited',
        createdAt: { gte: new Date(Date.now() - SOFT_BOUNCE_WINDOW_DAYS * 24 * 60 * 60 * 1000) },
      },
    });
    if (refusals >= REFUSAL_LIMIT) {
      await markBounced(email);
      // Shown on the recipient row as "Bounced: Address retired after ...".
      const label = note.slice(0, note.indexOf(': ') + 2);
      await db.emailLog.updateMany({
        where: { id: log.id },
        data: { error: `${label}${RETIRED_NOTE}. ${note.slice(label.length)}`.slice(0, 500) },
      });
    }
  }
  if (log.origin !== 'CAMPAIGN' || !log.originId) return true;
  const recipient = await db.broadcastRecipient.findUnique({ where: { id: log.originId }, select: { broadcastId: true } });
  if (recipient) await checkCampaignHealthQuietly(recipient.broadcastId);
  return true;
}

/** Many bounced confirmations mean bots are using a form. Never breaks the webhook. */
async function checkSignupBouncesQuietly(formId: string): Promise<void> {
  try {
    await checkSignupBounces(formId);
  } catch (err) {
    console.error('Signup bounce check failed:', formId, err);
  }
}

/** A bounce naming a blocklist may mean the sending server is listed. Never breaks the webhook. */
async function checkNamedBlocklist(bounceKind: string | undefined): Promise<void> {
  const list = bounceKind?.startsWith('blocklist:') ? bounceKind.slice('blocklist:'.length) : null;
  if (!list) return;
  try {
    await checkBlocklist(list);
  } catch (err) {
    console.error('Blocklist check failed:', list, err);
  }
}

/**
 * Applies one reported event.
 * - Hard bounce: the contact is marked BOUNCED and the address suppressed.
 * - Complaint: the contact is unsubscribed and the address suppressed for good.
 * - Soft bounce naming an abandoned mailbox: retired at once.
 * - Other soft bounce: noted on the email; the mailbox may work next time. After SOFT_BOUNCE_LIMIT
 *   different emails soft-bounce within SOFT_BOUNCE_WINDOW_DAYS, it is treated as a hard bounce,
 *   because mailing a dead or permanently full mailbox hurts the sender's reputation.
 */
export async function recordDeliveryEvent(problem: DeliveryEvent): Promise<void> {
  const { email, kind, reason } = problem;

  if (kind === 'delivered' || kind === 'deferred' || kind === 'rejected') {
    await recordProgress(problem);
    return;
  }

  // Refused as unsolicited or blocklisted: about the sender, not the mailbox. The address stays deliverable,
  // unless the same text says the mailbox is gone (then it is a normal bounce) or it keeps refusing as spam
  // (see recordRefusal; blocklist refusals never retire it).
  const bounced = kind === 'hard_bounce' || kind === 'soft_bounce';
  const addressGone = SES_ADDRESS_GONE.test(problem.subtype ?? '');
  const classified = bounceKindValue(reason);
  // An SES "no such address" subtype outranks spam or blocklist wording in the diagnostic text.
  const why = addressGone && (classified === 'unsolicited' || classified.startsWith('blocklist')) ? 'no_such_user' : classified;
  const refusal = bounced && !addressGone && (why === 'unsolicited' || why.startsWith('blocklist')) && !hasMailboxGoneSignal(reason);

  // An abandoned mailbox will not come back, so there is nothing to retry. Someone who unsubscribed stays so.
  const abandoned = kind === 'soft_bounce' && why === 'abandoned';
  if (kind === 'hard_bounce' && !refusal) {
    await markBounced(email);
  } else if (abandoned) {
    await markBounced(email, ['SUBSCRIBED', 'DORMANT']);
  } else if (kind === 'complaint') {
    await db.contact.updateMany({
      where: { email, status: { notIn: ['UNSUBSCRIBED', 'BOUNCED'] } },
      data: { status: 'UNSUBSCRIBED' },
    });
    await suppress(email, 'COMPLAINT');
  }

  // The email this is about: by the provider's message id, else the latest one sent to the address.
  const log =
    (problem.messageId
      ? await db.emailLog.findFirst({
          where: { messageId: problem.messageId, toEmail: email },
          select: { id: true, origin: true, originId: true, bouncedAt: true },
        })
      : null) ??
    (await db.emailLog.findFirst({
      where: { toEmail: email, createdAt: { gte: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000) } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, origin: true, originId: true, bouncedAt: true },
    }));
  if (!log || log.bouncedAt) return;

  const note = `${kind === 'complaint' ? 'Spam complaint' : kind === 'hard_bounce' ? 'Bounced' : SOFT_BOUNCE_NOTE}: ${reason}`.slice(0, 500);
  // Complaints get no bounceKind.
  const bounceKind = kind === 'complaint' ? undefined : why;
  if (refusal) {
    if (await recordRefusal(email, log, note, bounceKind)) await checkNamedBlocklist(bounceKind);
    return;
  }
  if (kind === 'soft_bounce') {
    await db.emailLog.update({ where: { id: log.id }, data: { error: note, bounceKind } });
    // The first report only: the full-mailbox sweep counts its days from here.
    if (bounceKind === 'mailbox_full') {
      await db.emailLog.updateMany({ where: { id: log.id, softBouncedAt: null }, data: { softBouncedAt: new Date() } });
    }
    await checkNamedBlocklist(bounceKind);
    if (abandoned) return;
    const recent = await db.emailLog.count({
      where: {
        toEmail: email,
        bouncedAt: null,
        refusedAt: null,
        OR: [{ bounceKind: null }, { bounceKind: { not: 'unsolicited' } }],
        error: { startsWith: SOFT_BOUNCE_NOTE },
        createdAt: { gte: new Date(Date.now() - SOFT_BOUNCE_WINDOW_DAYS * 24 * 60 * 60 * 1000) },
      },
    });
    if (softBounceLimitReached(recent)) await markBounced(email);
    return;
  }

  const claimed = await db.emailLog.updateMany({
    where: { id: log.id, bouncedAt: null },
    data: { bouncedAt: new Date(), status: kind === 'complaint' ? 'COMPLAINED' : 'BOUNCED', error: note, bounceKind },
  });
  if (claimed.count === 0) return;

  if (log.origin === 'OPT_IN' && log.originId && kind === 'hard_bounce') await checkSignupBouncesQuietly(log.originId);

  if (log.origin === 'CAMPAIGN' && log.originId) {
    const recipient = await db.broadcastRecipient.findUnique({
      where: { id: log.originId },
      select: { id: true, broadcastId: true },
    });
    if (recipient) {
      if (kind === 'hard_bounce') {
        await db.broadcastRecipient.update({ where: { id: recipient.id }, data: { status: 'BOUNCED', error: note } });
      }
      await db.broadcast.update({
        where: { id: recipient.broadcastId },
        data: kind === 'complaint' ? { complaintCount: { increment: 1 } } : { bouncedCount: { increment: 1 } },
      });
      await checkCampaignHealthQuietly(recipient.broadcastId);
    }
  }
  await checkNamedBlocklist(bounceKind);
}

/** The old name. */
export const recordDeliveryProblem = recordDeliveryEvent;
