import { db } from '@/lib/db';
import { sendingStopped } from '@/lib/deliverability/sending-stop';
import { SENT_STATUSES } from '@/lib/deliverability/campaign-guard';
import { LIMITS } from '@/lib/deliverability/limits';

export interface HealthSummary {
  days: number;
  sent: number;
  deliveredPct: number;
  bouncePct: number;
  /** Share of emails the receiving server refused as unsolicited or blocklisted. */
  refusedPct: number;
  complaintPct: number;
  unsubscribePct: number;
  healthy: boolean;
  /** Why all marketing sending is stopped, or null while it is running. */
  stopReason: string | null;
}

const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);

/**
 * Deliverability over the last `days` days, from the email log: every email the
 * app sent (campaigns, sequences, automations), not only campaigns.
 * Healthy means at least 95% delivered (failed sends count against it), bounces
 * under 2%, spam complaints under 0.1% (the usual thresholds mailbox providers watch) and refusals
 * no higher than the campaign pause level for refusals (LIMITS.pause.refusal).
 * Sent counts every email that went out, bounced and complained ones included (SENT_STATUSES).
 */
export async function getHealthSummary(days = 30): Promise<HealthSummary> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const inWindow = { createdAt: { gte: since } };

  const [attempted, failed, bounced, refused, unsubscribed, complaints] = await Promise.all([
    db.emailLog.count({ where: { ...inWindow, status: { in: [...SENT_STATUSES, 'FAILED'] } } }).catch(() => 0),
    db.emailLog.count({ where: { ...inWindow, status: 'FAILED' } }).catch(() => 0),
    db.emailLog.count({ where: { ...inWindow, bouncedAt: { not: null }, refusedAt: null } }).catch(() => 0),
    db.emailLog.count({ where: { ...inWindow, refusedAt: { not: null } } }).catch(() => 0),
    db.emailLog.count({ where: { ...inWindow, unsubscribedAt: { not: null } } }).catch(() => 0),
    db.suppression.count({ where: { reason: 'COMPLAINT', createdAt: { gte: since } } }).catch(() => 0),
  ]);

  const stop = await sendingStopped().catch(() => ({ stopped: false, reason: null }));
  const sent = Math.max(attempted - failed, 0);
  const delivered = Math.max(sent - bounced - refused, 0);
  const bouncePct = pct(bounced, sent);
  const refusedPct = pct(refused, sent);
  const complaintPct = pct(complaints, sent);

  const deliveredPct = attempted > 0 ? pct(delivered, attempted) : 100;

  return {
    days,
    sent,
    deliveredPct,
    bouncePct,
    refusedPct,
    complaintPct,
    unsubscribePct: pct(unsubscribed, sent),
    healthy:
      !stop.stopped && deliveredPct >= 95 && bouncePct < 2 && complaintPct < 0.1 && refusedPct <= LIMITS.pause.refusal.rate * 100,
    stopReason: stop.stopped ? stop.reason ?? 'rates passed the safe limit' : null,
  };
}

/** 100, 99.4, 1.3, 0: one decimal only when it says something. */
export function formatPct(value: number): string {
  if (value === 0 || value >= 99.95) return `${Math.round(value)}%`;
  return `${value < 10 ? value.toFixed(1) : Math.round(value)}%`.replace('.0%', '%');
}
