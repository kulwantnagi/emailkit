import { db } from '@/lib/db';

/**
 * Send history (per-email logs, link clicks and campaign recipient rows) grows by
 * one row per email sent, forever. This deletes rows older than the retention
 * period so the database stays a predictable size.
 *
 * Nothing a reader or a report needs is lost: campaigns keep their own totals,
 * each contact keeps its last-engaged date, and links in old emails still work
 * (click links carry their own signed destination).
 *
 * LOG_RETENTION_MONTHS sets the period (default 24). 0 keeps everything.
 */
export const DEFAULT_RETENTION_MONTHS = 24;

// D1 allows about 100 bound parameters per query.
const BATCH = 80;
// Per table per run, so one run never holds the database for long. The hourly
// run works through any backlog a few thousand rows at a time.
const MAX_BATCHES = 50;

// Campaigns whose recipient rows are no longer needed for sending.
const FINISHED_CAMPAIGN = ['SENT', 'FAILED', 'CANCELLED'];

export function retentionMonths(raw: string | undefined = process.env.LOG_RETENTION_MONTHS): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_RETENTION_MONTHS;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_RETENTION_MONTHS;
  return Math.floor(n);
}

/** The moment before which send history is deleted, or null to keep everything. */
export function retentionCutoff(now: Date, months: number): Date | null {
  if (months <= 0) return null;
  const cutoff = new Date(now.getTime());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return cutoff;
}

type IdRow = { id: string };
type Table = {
  findMany(args: { where: object; select: { id: true }; take: number }): Promise<IdRow[]>;
  deleteMany(args: { where: { id: { in: string[] } } }): Promise<{ count: number }>;
};

async function pruneTable(table: Table, where: object): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const rows = await table.findMany({ where, select: { id: true }, take: BATCH });
    if (rows.length === 0) break;
    const result = await table.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
    deleted += result.count;
    if (rows.length < BATCH) break;
  }
  return deleted;
}

export interface PruneResult {
  cutoff: string | null;
  clicks: number;
  logs: number;
  recipients: number;
}

export async function pruneOldSendLogs(
  now: Date = new Date(),
  months: number = retentionMonths(),
  client: { emailClick: Table; emailLog: Table; broadcastRecipient: Table } = db as never,
): Promise<PruneResult> {
  const cutoff = retentionCutoff(now, months);
  if (!cutoff) return { cutoff: null, clicks: 0, logs: 0, recipients: 0 };

  const old = { createdAt: { lt: cutoff } };
  // Clicks first: they point at logs.
  const clicks = await pruneTable(client.emailClick, old);
  const logs = await pruneTable(client.emailLog, old);
  const recipients = await pruneTable(client.broadcastRecipient, {
    ...old,
    broadcast: { status: { in: FINISHED_CAMPAIGN } },
  });
  return { cutoff: cutoff.toISOString(), clicks, logs, recipients };
}
