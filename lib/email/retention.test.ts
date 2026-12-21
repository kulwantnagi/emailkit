import { describe, expect, it } from 'vitest';
import { pruneOldSendLogs, retentionCutoff, retentionMonths } from './retention';

describe('retentionMonths', () => {
  it('defaults to 24 months', () => {
    expect(retentionMonths(undefined)).toBe(24);
    expect(retentionMonths('')).toBe(24);
    expect(retentionMonths('nonsense')).toBe(24);
    expect(retentionMonths('-3')).toBe(24);
  });

  it('reads the setting, with 0 meaning keep everything', () => {
    expect(retentionMonths('36')).toBe(36);
    expect(retentionMonths('0')).toBe(0);
  });
});

describe('retentionCutoff', () => {
  it('goes back whole calendar months', () => {
    expect(retentionCutoff(new Date('2026-12-21T10:00:00Z'), 24)?.toISOString()).toBe('2024-12-21T10:00:00.000Z');
  });

  it('is null when nothing should be deleted', () => {
    expect(retentionCutoff(new Date(), 0)).toBeNull();
  });
});

function fakeTable(ids: string[]) {
  const rows = [...ids];
  const calls: { where: object }[] = [];
  return {
    calls,
    rows,
    async findMany({ where, take }: { where: object; take: number }) {
      calls.push({ where });
      return rows.slice(0, take).map((id) => ({ id }));
    },
    async deleteMany({ where }: { where: { id: { in: string[] } } }) {
      const gone = new Set(where.id.in);
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) if (gone.has(rows[i])) rows.splice(i, 1);
      return { count: before - rows.length };
    },
  };
}

describe('pruneOldSendLogs', () => {
  const now = new Date('2026-12-21T00:00:00Z');

  it('deletes old rows in batches and only finished campaigns\u2019 recipients', async () => {
    const clicks = fakeTable(Array.from({ length: 200 }, (_, i) => `c${i}`));
    const logs = fakeTable(['l1', 'l2']);
    const recipients = fakeTable(['r1']);
    const result = await pruneOldSendLogs(now, 24, { emailClick: clicks, emailLog: logs, broadcastRecipient: recipients });

    expect(result).toEqual({ cutoff: '2024-12-21T00:00:00.000Z', clicks: 200, logs: 2, recipients: 1 });
    expect(clicks.calls.length).toBe(3); // 80 + 80 + 40
    expect(recipients.calls[0].where).toMatchObject({ broadcast: { status: { in: ['SENT', 'FAILED', 'CANCELLED'] } } });
    expect(logs.calls[0].where).toEqual({ createdAt: { lt: new Date('2024-12-21T00:00:00Z') } });
  });

  it('stops after a bounded amount of work per run', async () => {
    const clicks = fakeTable(Array.from({ length: 10_000 }, (_, i) => `c${i}`));
    const result = await pruneOldSendLogs(now, 24, { emailClick: clicks, emailLog: fakeTable([]), broadcastRecipient: fakeTable([]) });
    expect(result.clicks).toBe(4000);
    expect(clicks.rows.length).toBe(6000);
  });

  it('does nothing when retention is off', async () => {
    const logs = fakeTable(['l1']);
    const result = await pruneOldSendLogs(now, 0, { emailClick: fakeTable([]), emailLog: logs, broadcastRecipient: fakeTable([]) });
    expect(result).toEqual({ cutoff: null, clicks: 0, logs: 0, recipients: 0 });
    expect(logs.calls.length).toBe(0);
  });
});
