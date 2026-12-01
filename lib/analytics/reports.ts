/**
 * Pure aggregation for the reporting screens, kept apart from the database so the
 * arithmetic can be tested.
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
