import { db } from '@/lib/db';
import { raiseAlert } from './alerts';
import { describeVerdict, judgeRates, type RateCounts, type RateVerdict } from './rate-levels';

/**
 * Counts campaign emails the way the deliverability limits are judged.
 * sent = SENT, BOUNCED or COMPLAINED (a bounce or complaint was first a send);
 * bounced, complained = those statuses; unsubscribed = the reader unsubscribed from that email.
 * `refused` stays 0 until provider refusals are recorded.
 */
export type CountScope = {
  /** Only emails of this campaign. Left out: every campaign email. */
  broadcastId?: string;
  /** Only emails created after this time. */
  since?: Date | null;
};

/** The FROM/WHERE part of the counting query, with its bound `?` parameters in order. */
export function countsWhere(scope: CountScope): { from: string; params: unknown[] } {
  const params: unknown[] = [];
  let from = 'FROM "EmailLog" l';
  if (scope.broadcastId) {
    from += ' JOIN "BroadcastRecipient" r ON l."originId" = r."id" AND r."broadcastId" = ?';
    params.push(scope.broadcastId);
  }
  from += ` WHERE l."origin" = 'CAMPAIGN'`;
  if (scope.since) {
    from += ' AND l."createdAt" > ?';
    params.push(scope.since);
  }
  return { from, params };
}

/** One aggregate query. SQLite and D1 may return bigint or number, so everything goes through Number(). */
export async function countCampaignEmails(scope: CountScope): Promise<RateCounts> {
  const { from, params } = countsWhere(scope);
  const rows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(
    `SELECT
       SUM(CASE WHEN l."status" IN ('SENT', 'BOUNCED', 'COMPLAINED') THEN 1 ELSE 0 END) AS sent,
       SUM(CASE WHEN l."status" = 'BOUNCED' THEN 1 ELSE 0 END) AS bounced,
       SUM(CASE WHEN l."status" = 'COMPLAINED' THEN 1 ELSE 0 END) AS complained,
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
    refused: 0,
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
    data: { status: 'PAUSED', pausedAt: new Date(), pausedReason: reason, lockedUntil: null },
  });
  if (paused.count > 0) {
    await raiseAlert('campaign_paused', `campaign_paused:${broadcastId}`, `A campaign was paused. ${reason}.`);
  }
  return verdict;
}

/** For webhook and unsubscribe handlers: a failed health check must never fail the request that triggered it. */
export async function checkCampaignHealthQuietly(broadcastId: string): Promise<void> {
  try {
    await checkCampaignHealth(broadcastId);
  } catch (error) {
    console.error(`Campaign health check failed [${broadcastId}]:`, error);
  }
}
