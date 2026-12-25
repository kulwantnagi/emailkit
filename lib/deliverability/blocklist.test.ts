import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory stand-ins for the tables blocklist.ts and alerts.ts touch.
const store = vi.hoisted(() => {
  const state = { logs: [] as any[], alerts: [] as any[] };
  const match = (row: any, where: any): boolean =>
    Object.entries(where).every(([k, v]: [string, any]) => {
      if (k === 'OR') return v.some((w: any) => match(row, w));
      if (v && typeof v === 'object' && 'gte' in v) return row[k] !== null && row[k] >= v.gte;
      if (v && typeof v === 'object' && 'not' in v) return row[k] !== v.not;
      return row[k] === v;
    });
  const db = {
    emailLog: { findMany: async ({ where }: any) => state.logs.filter((r) => match(r, where)) },
    deliverabilityAlert: {
      findUnique: async ({ where }: any) => state.alerts.find((r) => match(r, where)) ?? null,
      create: async ({ data }: any) => {
        if (state.alerts.some((r) => r.key === data.key)) throw new Error('Unique constraint');
        state.alerts.push({ resolvedAt: null, emailedAt: null, ...data });
      },
      updateMany: async ({ where, data }: any) => {
        const hit = state.alerts.filter((r) => match(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      },
    },
    user: { findMany: async () => [{ email: 'owner@x.co' }] },
  };
  return { state, db, send: vi.fn(async () => ({ ok: true })) };
});
vi.mock('@/lib/db', () => ({ db: store.db }));
vi.mock('@/lib/email/delivery', () => ({ sendEmail: store.send }));

import { blocklistDomainsLastHour, checkBlocklist } from './blocklist';

const { state, send } = store;
const NOW = new Date('2026-12-25T10:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const row = (toEmail: string, minutes = 5, over: Record<string, unknown> = {}) => ({
  toEmail,
  bounceKind: 'blocklist:spamhaus',
  bouncedAt: ago(minutes),
  createdAt: ago(minutes + 1),
  ...over,
});

beforeEach(() => {
  state.logs = [];
  state.alerts = [];
  send.mockClear();
});

describe('blocklistDomainsLastHour', () => {
  it('counts repeat rows for one domain once, whatever the letter case', async () => {
    state.logs = [row('a@one.com'), row('b@one.com'), row('c@ONE.com'), row('d@One.Com'), row('e@two.com')];
    expect(await blocklistDomainsLastHour('spamhaus', NOW)).toBe(2);
  });

  it('ignores rows older than 60 minutes and rows for another list', async () => {
    state.logs = [
      row('a@one.com', 59),
      row('b@two.com', 61),
      row('c@three.com', 5, { bounceKind: 'blocklist:barracuda' }),
      row('d@four.com', 5, { bounceKind: 'unsolicited' }),
    ];
    expect(await blocklistDomainsLastHour('spamhaus', NOW)).toBe(1);
  });

  it('counts a soft bounce, which has no bouncedAt, by when the email was sent', async () => {
    state.logs = [
      row('a@one.com', 0, { bouncedAt: null, createdAt: ago(10) }),
      row('b@two.com', 0, { bouncedAt: null, createdAt: ago(90) }),
    ];
    expect(await blocklistDomainsLastHour('spamhaus', NOW)).toBe(1);
  });
});

describe('checkBlocklist', () => {
  it('2 domains stay quiet', async () => {
    state.logs = [row('a@one.com'), row('b@two.com'), row('c@two.com')];
    await checkBlocklist('spamhaus', NOW);
    expect(state.alerts).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  it('3 domains alert once a day', async () => {
    state.logs = [row('a@one.com'), row('b@two.com'), row('c@three.com')];
    await checkBlocklist('spamhaus', NOW);
    await checkBlocklist('spamhaus', NOW);
    expect(state.alerts).toHaveLength(1);
    expect(state.alerts[0]).toMatchObject({
      kind: 'blocklist',
      key: 'blocklist:spamhaus:2026-12-25',
      message:
        "Receiving servers say your sending server is listed on spamhaus. Check your provider's dashboard; with Amazon SES, open a support case.",
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not email again the same day after an admin dismisses it, but does the next day', async () => {
    state.logs = [row('a@one.com'), row('b@two.com'), row('c@three.com')];
    await checkBlocklist('spamhaus', NOW);
    state.alerts[0].resolvedAt = NOW;
    await checkBlocklist('spamhaus', NOW);
    expect(send).toHaveBeenCalledTimes(1);

    const tomorrow = new Date(NOW.getTime() + 86_400_000);
    state.logs = ['one', 'two', 'three'].map((d) => row(`a@${d}.com`, 0, { bouncedAt: tomorrow }));
    await checkBlocklist('spamhaus', tomorrow);
    expect(send).toHaveBeenCalledTimes(2);
    expect(state.alerts.map((a) => a.key)).toEqual(['blocklist:spamhaus:2026-12-25', 'blocklist:spamhaus:2026-12-26']);
  });
});
