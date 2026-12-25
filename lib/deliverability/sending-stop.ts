import { db } from '@/lib/db';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { raiseAlert, resolveAlert } from './alerts';
import { POSTMASTER_REASON_PREFIX, resolvePostmasterAlertsIfClear, SENT_STATUSES } from './campaign-guard';
import { describeVerdict, judgeRates, type RateCounts, type RateVerdict } from './rate-levels';

const DAY_MS = 24 * 60 * 60 * 1000;
const SETTING_ID = 'default';
const ALERT_KEY = 'sending_stopped';
const SENT = new Set<string>(SENT_STATUSES);

/** The window the instance is judged over: the last `days`, but never before the last lift. */
async function windowStart(days: number, now: Date): Promise<Date> {
  const windowed = new Date(now.getTime() - days * DAY_MS);
  const setting = await db.emailSetting.findUnique({
    where: { id: SETTING_ID },
    select: { sendingStopLiftedAt: true },
  });
  const lifted = setting?.sendingStopLiftedAt;
  return lifted && lifted.getTime() > windowed.getTime() ? lifted : windowed;
}

/**
 * Counts every email in the log over the window, by the same rule as the campaign counts
 * (status lists shared through SENT_STATUSES). A refusal (refusedAt set) is a BOUNCED email that counts as
 * `refused` and not as `bounced`; it is still sent.
 */
export async function instanceCounts(days = 7, now: Date = new Date()): Promise<RateCounts> {
  const where = { createdAt: { gte: await windowStart(days, now) } };
  const [byStatus, refused, unsubscribed] = await Promise.all([
    db.emailLog.groupBy({ by: ['status'], where: { ...where, refusedAt: null }, _count: { _all: true } }),
    db.emailLog.count({ where: { ...where, refusedAt: { not: null }, status: { in: [...SENT_STATUSES] } } }),
    db.emailLog.count({ where: { ...where, unsubscribedAt: { not: null } } }),
  ]);
  const counts: RateCounts = { sent: refused, bounced: 0, complained: 0, refused, unsubscribed };
  for (const row of byStatus) {
    const n = row._count._all;
    if (SENT.has(row.status)) counts.sent += n;
    if (row.status === 'BOUNCED') counts.bounced += n;
    if (row.status === 'COMPLAINED') counts.complained += n;
  }
  return counts;
}

export async function sendingStopped(): Promise<{ stopped: boolean; reason: string | null }> {
  const setting = await db.emailSetting.findUnique({
    where: { id: SETTING_ID },
    select: { sendingStoppedAt: true, sendingStoppedReason: true },
  });
  if (!setting?.sendingStoppedAt) return { stopped: false, reason: null };
  return { stopped: true, reason: setting.sendingStoppedReason ?? null };
}

/** The refusal a send request gets while sending is stopped. */
export function stoppedMessage(reason: string | null): string {
  return `Sending is stopped: ${reason ?? 'rates passed the safe limit'}. An admin can lift the stop in Settings → Delivery.`;
}

/**
 * Stops all marketing sending when the last 7 days pass the block level. A stop that is already
 * on is left as it is (no second update, no second alert).
 */
export async function evaluateSendingStop(now: Date = new Date()): Promise<RateVerdict> {
  if ((await sendingStopped()).stopped) return null;

  const verdict = judgeRates(await instanceCounts(7, now), 'block');
  if (!verdict) return null;

  const reason = describeVerdict(verdict);
  if (await stopSending(reason, now)) {
    await raiseAlert('sending_stopped', ALERT_KEY, `All marketing sending is stopped. ${reason} over the last 7 days.`);
  }
  return verdict;
}

/**
 * Turns the instance stop on with this reason. Returns false when it was already on (the first
 * reason is kept, and nothing is recorded). Shared by the 7-day rate check and the Gmail Postmaster check.
 */
export async function stopSending(reason: string, now: Date = new Date(), postmasterDate?: string): Promise<boolean> {
  // postmasterDate: the Gmail figure a Postmaster stop is for, recorded with the stop (kept after a lift).
  const stopped = await db.emailSetting.updateMany({
    where: { id: SETTING_ID, sendingStoppedAt: null },
    data: {
      sendingStoppedAt: now,
      sendingStoppedReason: reason,
      ...(postmasterDate ? { stoppedForPostmasterDate: postmasterDate } : {}),
    },
  });
  return stopped.count > 0;
}

/**
 * When the stop that is on is the Postmaster check's own (made for an earlier Gmail figure), records
 * that it also covers the figure of `postmasterDate`, so one lift settles both. False when sending is
 * not stopped, or is stopped for another reason.
 */
export async function coverWithPostmasterStop(postmasterDate: string): Promise<boolean> {
  const covered = await db.emailSetting.updateMany({
    where: { id: SETTING_ID, sendingStoppedAt: { not: null }, sendingStoppedReason: { startsWith: POSTMASTER_REASON_PREFIX } },
    data: { stoppedForPostmasterDate: postmasterDate },
  });
  return covered.count > 0;
}

/**
 * Lifts the stop. Emails sent before this moment no longer count toward the next check. Resolves the
 * stop alert, and the Postmaster banner too unless a campaign is still paused for a Gmail figure.
 */
export async function liftSendingStop(userId: string, actorEmail = '', ip?: string): Promise<void> {
  await db.emailSetting.updateMany({
    where: { id: SETTING_ID },
    data: { sendingStoppedAt: null, sendingStoppedReason: null, sendingStopLiftedAt: new Date() },
  });
  logAuditEvent({ action: 'SENDING_STOP_LIFTED', actorId: userId, actorEmail, ip });
  await resolveAlert(ALERT_KEY);
  await resolvePostmasterAlertsIfClear();
}
