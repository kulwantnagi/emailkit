import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { emailLog: { count: vi.fn() }, suppression: { count: vi.fn() } } }));
vi.mock('@/lib/deliverability/sending-stop', () => ({ sendingStopped: vi.fn(async () => ({ stopped: false, reason: null })) }));

import { db } from '@/lib/db';
import { getHealthSummary } from './health';

const mocked = db as any;

/** Fake counts by the shape of each query in getHealthSummary. */
function counts(c: { sent?: number; failed?: number; bounced?: number; complainedLogs?: number; refused?: number; complaints?: number }) {
  const { sent = 0, failed = 0, bounced = 0, complainedLogs = 0, refused = 0, complaints = 0 } = c;
  mocked.emailLog.count.mockImplementation(async ({ where }: any) => {
    if (where.status?.in) {
      const s: string[] = where.status.in;
      return (s.includes('SENT') ? sent : 0) + (s.includes('FAILED') ? failed : 0) + (s.includes('BOUNCED') ? bounced + refused : 0) + (s.includes('COMPLAINED') ? complainedLogs : 0);
    }
    if (where.status === 'FAILED') return failed;
    if (where.refusedAt?.not === null) return refused;
    if (where.bouncedAt) return bounced;
    return 0;
  });
  mocked.suppression.count.mockResolvedValue(complaints);
}

beforeEach(() => vi.clearAllMocks());

describe('getHealthSummary', () => {
  it('counts bounced and complained emails as sent', async () => {
    counts({ sent: 90, bounced: 1, complainedLogs: 0, refused: 9 });
    const summary = await getHealthSummary();
    expect(summary.sent).toBe(100);
    expect(summary.bouncePct).toBeCloseTo(1);
    expect(summary.refusedPct).toBeCloseTo(9);
    expect(summary.deliveredPct).toBeCloseTo(90);
  });

  it('is not healthy when refusals pass the refusal limit, even with few bounces', async () => {
    counts({ sent: 970, refused: 30 }); // 3% refused, 0 bounces
    const summary = await getHealthSummary();
    expect(summary.deliveredPct).toBeCloseTo(97);
    expect(summary.healthy).toBe(false);
  });

  it('is healthy with refusals under the limit', async () => {
    counts({ sent: 990, refused: 10 }); // 1% refused
    expect((await getHealthSummary()).healthy).toBe(true);
  });
});
