import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    broadcast: { findUnique: vi.fn(), updateMany: vi.fn(), count: vi.fn() },
    $queryRawUnsafe: vi.fn(),
  },
}));
vi.mock('./alerts', () => ({ raiseAlert: vi.fn(), resolveAlert: vi.fn() }));

import { db } from '@/lib/db';
import { raiseAlert } from './alerts';
import { campaignCounts, checkCampaignHealth, countsWhere, pauseSendingCampaigns, postmasterPausedCount } from './campaign-guard';

const mocked = db as any;
const row = (o: Record<string, unknown> = {}) => [{ sent: 0, bounced: 0, complained: 0, unsubscribed: 0, refused: 0, ...o }];

beforeEach(() => {
  vi.clearAllMocks();
  mocked.broadcast.updateMany.mockResolvedValue({ count: 1 });
});

describe('campaignCounts', () => {
  it('counts sent, bounced, complained and unsubscribed in one query, as numbers', async () => {
    mocked.$queryRawUnsafe.mockResolvedValue(row({ sent: BigInt(200), bounced: BigInt(6), complained: 1, refused: BigInt(3), unsubscribed: BigInt(2) }));
    const counts = await campaignCounts('b1');
    expect(counts).toEqual({ sent: 200, bounced: 6, complained: 1, refused: 3, unsubscribed: 2 });
    expect(mocked.$queryRawUnsafe).toHaveBeenCalledTimes(1);
    const [sql, ...params] = mocked.$queryRawUnsafe.mock.calls[0];
    expect(sql).toMatch(/FROM "BroadcastRecipient" r CROSS JOIN "EmailLog" l/);
    expect(params).toEqual(['b1']);
  });

  it('only counts emails created after `since`', async () => {
    mocked.$queryRawUnsafe.mockResolvedValue(row());
    const since = new Date('2026-12-01T00:00:00Z');
    await campaignCounts('b1', since);
    const [sql, ...params] = mocked.$queryRawUnsafe.mock.calls[0];
    expect(sql).toContain('julianday');
    expect(params).toEqual(['b1', since.getTime()]);
  });

  it('countsWhere with no scope has no broadcast join parameters', () => {
    expect(countsWhere({}).params).toEqual([]);
  });
});

describe('checkCampaignHealth', () => {
  it('pauses a sending campaign past the bounce level', async () => {
    mocked.broadcast.findUnique.mockResolvedValue({ status: 'SENDING', pauseOverrideAt: null });
    mocked.$queryRawUnsafe.mockResolvedValue(row({ sent: 200, bounced: 6 }));
    const verdict = await checkCampaignHealth('b1');
    expect(verdict).toMatchObject({ level: 'pause', metric: 'bounce' });
    const call = mocked.broadcast.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'b1', status: 'SENDING' });
    expect(call.data.status).toBe('PAUSED');
    expect(call.data.pausedReason).toContain('Bounce rate of 3.00%');
    expect(call.data.pausedAt).toBeInstanceOf(Date);
    // The running batch owns the lock; pausing must not free it for a second batch.
    expect(call.data).not.toHaveProperty('lockedUntil');
    expect(raiseAlert).toHaveBeenCalledWith('campaign_paused', 'campaign_paused:b1', expect.stringContaining('Bounce rate'));
  });

  it('pauses past 2% refusals with at least 10', async () => {
    mocked.broadcast.findUnique.mockResolvedValue({ status: 'SENDING', pauseOverrideAt: null });
    mocked.$queryRawUnsafe.mockResolvedValue(row({ sent: 400, refused: 12 }));
    const verdict = await checkCampaignHealth('b1');
    expect(verdict).toMatchObject({ level: 'pause', metric: 'refusal' });
    expect(mocked.broadcast.updateMany.mock.calls[0][0].data.status).toBe('PAUSED');
  });

  it('does not pause on fewer than 10 refusals', async () => {
    mocked.broadcast.findUnique.mockResolvedValue({ status: 'SENDING', pauseOverrideAt: null });
    mocked.$queryRawUnsafe.mockResolvedValue(row({ sent: 100, refused: 9 }));
    expect(await checkCampaignHealth('b1')).toBeNull();
  });

  it('leaves a healthy campaign alone', async () => {
    mocked.broadcast.findUnique.mockResolvedValue({ status: 'SENDING', pauseOverrideAt: null });
    mocked.$queryRawUnsafe.mockResolvedValue(row({ sent: 200, bounced: 1 }));
    expect(await checkCampaignHealth('b1')).toBeNull();
    expect(mocked.broadcast.updateMany).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
  });

  it('late bounce on a sent campaign does not pause it', async () => {
    mocked.broadcast.findUnique.mockResolvedValue({ status: 'SENT', pauseOverrideAt: null });
    expect(await checkCampaignHealth('b1')).toBeNull();
    expect(mocked.$queryRawUnsafe).not.toHaveBeenCalled();
    expect(mocked.broadcast.updateMany).not.toHaveBeenCalled();
  });

  it('resumed campaign judges only emails sent after resume', async () => {
    const resumed = new Date('2026-12-20T10:00:00Z');
    mocked.broadcast.findUnique.mockResolvedValue({ status: 'SENDING', pauseOverrideAt: resumed });
    mocked.$queryRawUnsafe.mockResolvedValue(row({ sent: 50 }));
    await checkCampaignHealth('b1');
    expect(mocked.$queryRawUnsafe.mock.calls[0].slice(1)).toEqual(['b1', resumed.getTime()]);
  });

  it('does not raise an alert when the campaign stopped sending in the meantime', async () => {
    mocked.broadcast.findUnique.mockResolvedValue({ status: 'SENDING', pauseOverrideAt: null });
    mocked.$queryRawUnsafe.mockResolvedValue(row({ sent: 200, bounced: 6 }));
    mocked.broadcast.updateMany.mockResolvedValue({ count: 0 });
    await checkCampaignHealth('b1');
    expect(raiseAlert).not.toHaveBeenCalled();
  });
});

describe('pauseSendingCampaigns (Gmail Postmaster)', () => {
  // A tiny in-memory broadcast table that applies the where clause the way Prisma does.
  function table(rows: Array<{ id: string; status: string; pausedForPostmasterDate: string | null; pauseOverrideAt?: Date | null }>) {
    const matches = (r: any, w: any): boolean =>
      r.status === w.status &&
      w.OR.some((c: any) =>
        c.pausedForPostmasterDate === null
          ? r.pausedForPostmasterDate === null
          : r.pausedForPostmasterDate !== null && r.pausedForPostmasterDate < c.pausedForPostmasterDate.lt
      );
    mocked.broadcast.updateMany.mockImplementation(async ({ where, data }: any) => {
      const hit = rows.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    });
    return rows;
  }
  const at = new Date('2026-12-25T06:00:00Z');

  it('pauses SENDING campaigns with the reason and records the figure date', async () => {
    const rows = table([{ id: 'a', status: 'SENDING', pausedForPostmasterDate: null }]);
    await expect(pauseSendingCampaigns('Gmail spam rate of 0.10% (limit 0.08%)', at, '2026-12-23')).resolves.toBe(1);
    expect(rows[0]).toMatchObject({
      status: 'PAUSED',
      pausedAt: at,
      pausedReason: 'Gmail spam rate of 0.10% (limit 0.08%)',
      pausedForPostmasterDate: '2026-12-23',
    });
  });

  it('a campaign resumed from a bounce pause is still paused by Postmaster', async () => {
    const rows = table([{ id: 'bounce', status: 'SENDING', pausedForPostmasterDate: null, pauseOverrideAt: new Date('2026-12-24T09:00:00Z') }]);
    await expect(pauseSendingCampaigns('r', at, '2026-12-23')).resolves.toBe(1);
    expect(rows[0].status).toBe('PAUSED');
  });

  it('a campaign resumed after a Postmaster pause for the same day is not re-paused', async () => {
    const rows = table([
      { id: 'same-day', status: 'SENDING', pausedForPostmasterDate: '2026-12-23' },
      { id: 'later-day', status: 'SENDING', pausedForPostmasterDate: '2026-12-24' },
      { id: 'older-day', status: 'SENDING', pausedForPostmasterDate: '2026-12-20' },
      { id: 'draft', status: 'DRAFT', pausedForPostmasterDate: null },
    ]);
    await expect(pauseSendingCampaigns('r', at, '2026-12-23')).resolves.toBe(1);
    expect(Object.fromEntries(rows.map((r) => [r.id, r.status]))).toEqual({
      'same-day': 'SENDING',
      'later-day': 'SENDING',
      'older-day': 'PAUSED',
      draft: 'DRAFT',
    });
  });
});

describe('postmasterPausedCount', () => {
  it('counts PAUSED campaigns paused for this figure date', async () => {
    mocked.broadcast.count.mockResolvedValue(2);
    await expect(postmasterPausedCount('2026-12-23')).resolves.toBe(2);
    expect(mocked.broadcast.count).toHaveBeenCalledWith({ where: { status: 'PAUSED', pausedForPostmasterDate: '2026-12-23' } });
  });
});
