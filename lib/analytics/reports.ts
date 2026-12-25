import { db } from '@/lib/db';
import { countsWhere, SENT_STATUSES } from '@/lib/deliverability/campaign-guard';
import { INBOX_PROVIDERS, type InboxProvider } from '@/lib/deliverability/inbox-provider';
import type { RateCounts } from '@/lib/deliverability/rate-levels';

/**
 * Aggregation for the reporting screens. Everything but providerBreakdown is pure,
 * so the arithmetic can be tested without a database.
 */

export interface LinkStat {
  url: string;
  totalClicks: number;
  uniqueClicks: number;
}

/** Per-link totals from raw click rows. "Unique" counts each email once per link. */
export function summariseLinkClicks(rows: Array<{ url: string; emailLogId: string }>): LinkStat[] {
  const byUrl = new Map<string, { total: number; people: Set<string> }>();
  for (const row of rows) {
    const entry = byUrl.get(row.url) ?? { total: 0, people: new Set<string>() };
    entry.total++;
    entry.people.add(row.emailLogId);
    byUrl.set(row.url, entry);
  }
  return [...byUrl.entries()]
    .map(([url, entry]) => ({ url, totalClicks: entry.total, uniqueClicks: entry.people.size }))
    .sort((a, b) => b.uniqueClicks - a.uniqueClicks || b.totalClicks - a.totalClicks || a.url.localeCompare(b.url));
}

/** A percentage with one decimal place; 0 when there is nothing to divide by. */
export function rate(part: number, whole: number): number {
  if (!whole || whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

export interface Breakdown {
  key: string;
  label: string;
  count: number;
  percent: number;
}

/** Turns grouped counts into rows for every known option, in the options' own order. */
export function breakdown(
  options: ReadonlyArray<{ key: string; label: string }>,
  counts: Record<string, number>
): Breakdown[] {
  const total = options.reduce((sum, option) => sum + (counts[option.key] || 0), 0);
  return options.map((option) => ({
    key: option.key,
    label: option.label,
    count: counts[option.key] || 0,
    percent: rate(counts[option.key] || 0, total),
  }));
}

/** delivered is null when the campaign has no delivery events at all (the provider sends none, or the
 * webhook is not set up), so the page shows "—" instead of a misleading 0. */
export type ProviderRow = { provider: InboxProvider } & RateCounts & { delivered: number | null; opened: number; clicked: number };

/**
 * A campaign's results split by the recipient's inbox provider, in the fixed order gmail, outlook,
 * yahoo, icloud, other; providers with nothing sent are left out. One aggregate query.
 * Counting rules match countCampaignEmails; opened counts people only (machine opens set machineOpenAt, not openedAt).
 */
export async function providerBreakdown(broadcastId: string): Promise<ProviderRow[]> {
  const { from, params } = countsWhere({ broadcastId });
  const rows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(
    `SELECT COALESCE(l."inboxProvider", 'other') AS provider,
       SUM(CASE WHEN l."status" IN (${SENT_STATUSES.map((status) => `'${status}'`).join(', ')}) THEN 1 ELSE 0 END) AS sent,
       SUM(CASE WHEN l."deliveredAt" IS NOT NULL THEN 1 ELSE 0 END) AS delivered,
       SUM(CASE WHEN l."status" = 'BOUNCED' AND l."refusedAt" IS NULL THEN 1 ELSE 0 END) AS bounced,
       SUM(CASE WHEN l."refusedAt" IS NOT NULL THEN 1 ELSE 0 END) AS refused,
       SUM(CASE WHEN l."status" = 'COMPLAINED' THEN 1 ELSE 0 END) AS complained,
       SUM(CASE WHEN l."openedAt" IS NOT NULL THEN 1 ELSE 0 END) AS opened,
       SUM(CASE WHEN l."clickedAt" IS NOT NULL THEN 1 ELSE 0 END) AS clicked,
       SUM(CASE WHEN l."unsubscribedAt" IS NOT NULL THEN 1 ELSE 0 END) AS unsubscribed
     ${from}
     GROUP BY COALESCE(l."inboxProvider", 'other')`,
    ...params
  );
  const n = (value: unknown) => Number(value ?? 0) || 0;
  const byProvider = new Map<InboxProvider, ProviderRow>();
  for (const row of rows) {
    // An unexpected stored value counts as 'other'; two groups may land on 'other', so add them up.
    const provider = (INBOX_PROVIDERS as readonly string[]).includes(String(row.provider)) ? (row.provider as InboxProvider) : 'other';
    const next: ProviderRow = {
      provider, sent: n(row.sent), delivered: n(row.delivered), bounced: n(row.bounced), refused: n(row.refused),
      complained: n(row.complained), opened: n(row.opened), clicked: n(row.clicked), unsubscribed: n(row.unsubscribed),
    };
    const prev = byProvider.get(provider);
    if (!prev) {
      byProvider.set(provider, next);
      continue;
    }
    for (const key of Object.keys(next) as (keyof ProviderRow)[]) {
      if (key !== 'provider') (prev[key] as number) += next[key] as number;
    }
  }
  const anyDelivered = [...byProvider.values()].some((row) => (row.delivered ?? 0) > 0);
  return INBOX_PROVIDERS.flatMap((provider) => {
    const row = byProvider.get(provider);
    if (!row || row.sent <= 0) return [];
    return [anyDelivered ? row : { ...row, delivered: null }];
  });
}
