import { LIMITS } from './limits';

export type RateCounts = {
  sent: number;
  bounced: number;
  complained: number;
  refused: number;
  unsubscribed: number;
};

export type Metric = 'bounce' | 'complaint' | 'refusal' | 'unsubscribe';

export type RateVerdict = {
  level: 'pause' | 'block';
  metric: Metric;
  rate: number;
  limit: number;
} | null;

type Limit = { rate: number; min: number };

// Checked in this order; the first metric over its limit wins.
const ORDER: { metric: Metric; count: keyof Omit<RateCounts, 'sent'> }[] = [
  { metric: 'bounce', count: 'bounced' },
  { metric: 'complaint', count: 'complained' },
  { metric: 'refusal', count: 'refused' },
  { metric: 'unsubscribe', count: 'unsubscribed' },
];

function limitFor(level: 'pause' | 'block', metric: Metric): Limit | undefined {
  return (LIMITS[level] as Partial<Record<Metric, Limit>>)[metric];
}

export function judgeRates(counts: RateCounts, level: 'pause' | 'block'): RateVerdict {
  if (counts.sent <= 0) return null;
  for (const { metric, count } of ORDER) {
    const limit = limitFor(level, metric);
    if (!limit) continue;
    const n = counts[count];
    const rate = n / counts.sent;
    if (n >= limit.min && rate > limit.rate) return { level, metric, rate, limit: limit.rate };
  }
  return null;
}

const LABELS: Record<Metric, string> = {
  bounce: 'Bounce',
  complaint: 'Complaint',
  refusal: 'Refusal',
  unsubscribe: 'Unsubscribe',
};

export function describeVerdict(v: NonNullable<RateVerdict>): string {
  return `${LABELS[v.metric]} rate of ${(v.rate * 100).toFixed(2)}% (limit ${(v.limit * 100).toFixed(2)}%)`;
}
