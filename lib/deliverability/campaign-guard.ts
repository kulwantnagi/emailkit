import { db } from '@/lib/db';
import { raiseAlert, resolveAlertsOfKind } from './alerts';
import { describeVerdict, judgeRates, type RateCounts, type RateVerdict } from './rate-levels';

/**
 * Counts campaign emails the way the deliverability limits are judged.
 * sent = SENT, BOUNCED or COMPLAINED (a bounce or complaint was first a send);
 * bounced = BOUNCED without refusedAt; refused = refusedAt set (refused as unsolicited or blocklisted; a refusal is not also a bounce);
 * complained = COMPLAINED; unsubscribed = the reader unsubscribed from that email.
 */
/** An email that was sent: a bounce or complaint was first a send. Shared by the campaign and instance counts. */
export const SENT_STATUSES = ['SENT', 'BOUNCED', 'COMPLAINED'] as const;

export type CountScope = {
  /** Only emails of this campaign. Left out: every campaign email. */
  broadcastId?: string;
  /** Only emails created after this time. */
  since?: Date | null;
};

/**
 * "createdAt" as epoch milliseconds, whatever way it was written: Prisma on SQLite stores integer
 * milliseconds, Prisma on D1 stores ISO text ("2026-12-20T10:00:00.123+00:00"), and a column default
 * stores "YYYY-MM-DD HH:MM:SS" text. Comparing the raw column to a bound Date would silently
 * match nothing when the formats differ.
 */
const CREATED_MS = `(CASE WHEN typeof(l."createdAt") = 'integer' THEN l."createdAt"
  ELSE CAST(round((julianday(l."createdAt") - 2440587.5) * 86400000) AS INTEGER) END)`;

/**
 * The FROM/WHERE part of the counting query, with its bound `?` parameters in order.
 * With a campaign it starts from that campaign's recipients (BroadcastRecipient_broadcastId index)
 * (CROSS JOIN pins that order, which SQLite would otherwise pick without statistics) and looks each email up by EmailLog(origin, originId); without one it is every campaign email.
 */
export function countsWhere(scope: CountScope): { from: string; params: unknown[] } {
  const params: unknown[] = [];
  let from: string;
  if (scope.broadcastId) {
    from = `FROM "BroadcastRecipient" r CROSS JOIN "EmailLog" l ON l."origin" = 'CAMPAIGN' AND l."originId" = r."id"
     WHERE r."broadcastId" = ?`;
    params.push(scope.broadcastId);
  } else {
    from = `FROM "EmailLog" l WHERE l."origin" = 'CAMPAIGN'`;
  }
  if (scope.since) {
    from += ` AND ${CREATED_MS} > ?`;
    params.push(scope.since.getTime());
  }
  return { from, params };
}

/** One aggregate query. SQLite and D1 may return bigint or number, so everything goes through Number(). */
export async function countCampaignEmails(scope: CountScope): Promise<RateCounts> {
  const { from, params } = countsWhere(scope);
  const rows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(
    `SELECT
       SUM(CASE WHEN l."status" IN (${SENT_STATUSES.map((status) => `'${status}'`).join(', ')}) THEN 1 ELSE 0 END) AS sent,
       SUM(CASE WHEN l."status" = 'BOUNCED' AND l."refusedAt" IS NULL THEN 1 ELSE 0 END) AS bounced,
       SUM(CASE WHEN l."status" = 'COMPLAINED' THEN 1 ELSE 0 END) AS complained,
       SUM(CASE WHEN l."refusedAt" IS NOT NULL THEN 1 ELSE 0 END) AS refused,
       SUM(CASE WHEN l."unsubscribedAt" IS NOT NULL THEN 1 ELSE 0 END) AS unsubscribed
     ${from}`,
    ...params
  );
  const row = rows[0] ?? {};
  const n = (value: unknown) => Number(value ?? 0) || 0;
  return {
    sent: n(row.sent),
    bounced: n(row.bounced),
    complained: n(row.complained),
    refused: n(row.refused),
    unsubscribed: n(row.unsubscribed),
  };
}

export function campaignCounts(broadcastId: string, since?: Date | null): Promise<RateCounts> {
  return countCampaignEmails({ broadcastId, since });
}

/**
 * Pauses a SENDING campaign whose rates are past the pause level. Does nothing for any other
 * status, so a late bounce on a finished campaign changes nothing. After a resume, only emails
 * created after `pauseOverrideAt` count, so the campaign is not paused again by the old ones.
 */
export async function checkCampaignHealth(broadcastId: string): Promise<RateVerdict> {
  const broadcast = await db.broadcast.findUnique({
    where: { id: broadcastId },
    select: { status: true, pauseOverrideAt: true },
  });
  if (!broadcast || broadcast.status !== 'SENDING') return null;

  const verdict = judgeRates(await campaignCounts(broadcastId, broadcast.pauseOverrideAt), 'pause');
  if (!verdict) return null;

  const reason = describeVerdict(verdict);
  const paused = await db.broadcast.updateMany({
    where: { id: broadcastId, status: 'SENDING' },
    data: { status: 'PAUSED', pausedAt: new Date(), pausedReason: reason },
  });
  if (paused.count > 0) {
    await raiseAlert('campaign_paused', `campaign_paused:${broadcastId}`, `A campaign was paused. ${reason}.`);
  }
  return verdict;
}

/**
 * The Gmail Postmaster pause: pauses every SENDING campaign for the figure of `postmasterDate`
 * (YYYY-MM-DD) and records that date on it. A campaign already paused by Postmaster for this day or
 * a later one, and since resumed by an admin, is left running. Any other resume (for example from a
 * bounce pause) does not exempt it. Returns how many were paused.
 */
export async function pauseSendingCampaigns(reason: string, now: Date, postmasterDate: string): Promise<number> {
  const paused = await db.broadcast.updateMany({
    where: {
      status: 'SENDING',
      OR: [{ pausedForPostmasterDate: null }, { pausedForPostmasterDate: { lt: postmasterDate } }],
    },
    data: { status: 'PAUSED', pausedAt: now, pausedReason: reason, pausedForPostmasterDate: postmasterDate },
  });
  return paused.count;
}

/** How many campaigns are paused right now by the Postmaster check for the figure of this date. */
export function postmasterPausedCount(postmasterDate: string): Promise<number> {
  return db.broadcast.count({ where: { status: 'PAUSED', pausedForPostmasterDate: postmasterDate } });
}

/** Every Postmaster pause and stop reason starts with this (see enforcePostmaster). */
export const POSTMASTER_REASON_PREFIX = 'Gmail spam rate';

/**
 * A campaign paused right now for a Gmail figure. pausedForPostmasterDate is kept after a resume and a
 * later rate pause overwrites pausedReason only, so both are checked.
 */
const POSTMASTER_PAUSED = {
  status: 'PAUSED',
  pausedForPostmasterDate: { not: null },
  pausedReason: { startsWith: POSTMASTER_REASON_PREFIX },
};

export function isPostmasterPause(b: { status: string; pausedReason: string | null; pausedForPostmasterDate: string | null }): boolean {
  return b.status === 'PAUSED' && b.pausedForPostmasterDate != null && (b.pausedReason ?? '').startsWith(POSTMASTER_REASON_PREFIX);
}

/**
 * Clears the Postmaster banner (every open postmaster_spam alert, whatever domain or figure) once
 * nothing is held for a Gmail figure any more: no campaign is still paused for one and sending is not
 * stopped for one. Called after a lift and after a resume. Returns whether it cleared. Never throws.
 */
export async function resolvePostmasterAlertsIfClear(): Promise<boolean> {
  try {
    const [paused, setting] = await Promise.all([
      db.broadcast.count({ where: POSTMASTER_PAUSED }),
      db.emailSetting.findUnique({ where: { id: 'default' }, select: { sendingStoppedAt: true, sendingStoppedReason: true } }),
    ]);
    if (paused > 0) return false;
    if (setting?.sendingStoppedAt && (setting.sendingStoppedReason ?? '').startsWith(POSTMASTER_REASON_PREFIX)) return false;
    await resolveAlertsOfKind('postmaster_spam');
    return true;
  } catch (err) {
    console.error('Could not clear the Postmaster alerts:', err);
    return false;
  }
}

/** For webhook and unsubscribe handlers: a failed health check must never fail the request that triggered it. */
export async function checkCampaignHealthQuietly(broadcastId: string): Promise<void> {
  try {
    await checkCampaignHealth(broadcastId);
  } catch (error) {
    console.error(`Campaign health check failed [${broadcastId}]:`, error);
  }
}
