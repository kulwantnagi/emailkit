import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// The Postmaster banner end to end: real postmaster, sending-stop, campaign-guard, alerts and resume route.
// Only the db (a small in-memory fake) and the mailer are fakes.
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', email: 'a@x.co', role: 'admin' } })) }));
vi.mock('@/lib/audit/audit-logger', () => ({ logAuditEvent: vi.fn() }));
const sendEmail = vi.hoisted(() => vi.fn(async () => ({ ok: true, provider: 'SMTP' })));
vi.mock('@/lib/email/delivery', () => ({ sendEmail }));

const state = vi.hoisted(() => ({
  alerts: [] as any[],
  setting: {} as Record<string, any>,
  conn: {} as Record<string, any>,
  broadcasts: [] as any[],
}));

/** Just enough of Prisma's where clauses for the queries under test. */
function matches(row: Record<string, any>, where: Record<string, any> = {}): boolean {
  return Object.entries(where).every(([field, cond]) => {
    const value = row[field];
    if (field === 'OR') return (cond as any[]).some((c) => matches(row, c));
    if (cond === null) return value == null;
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('not' in cond) return cond.not === null ? value != null : value !== cond.not;
      if ('startsWith' in cond) return typeof value === 'string' && value.startsWith(cond.startsWith);
      if ('lt' in cond) return value != null && value < cond.lt;
      if ('in' in cond) return cond.in.includes(value);
    }
    return value === cond;
  });
}

vi.mock('@/lib/sequences-processor', () => ({ processDueSequences: vi.fn(async () => 0) }));
vi.mock('@/lib/workflows/executor', () => ({ resumeDueWorkflowRuns: vi.fn(async () => 0) }));
vi.mock('@/lib/campaigns/queue', () => ({ processDueCampaigns: vi.fn(async () => 0) }));
vi.mock('@/lib/deliverability/sending-stop', async (orig) => ({ ...(await orig<any>()), evaluateSendingStop: vi.fn(async () => null) }));
const fetchSpy = vi.hoisted(() => vi.fn());

vi.mock('@/lib/db', () => ({
  db: {
    user: { findMany: vi.fn(async () => [{ email: 'owner@x.co' }]) },
    deliverabilityAlert: {
      findUnique: vi.fn(async ({ where }: any) => state.alerts.find((r) => r.key === where.key) ?? null),
      create: vi.fn(async ({ data }: any) => {
        if (state.alerts.some((r) => r.key === data.key)) throw new Error('Unique constraint failed');
        state.alerts.push({ resolvedAt: null, emailedAt: null, ...data });
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const hit = state.alerts.filter((r) => matches(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
    },
    emailSetting: {
      findUnique: vi.fn(async () => ({ ...state.setting })),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const { id: _id, ...rest } = where;
        if (!matches(state.setting, rest)) return { count: 0 };
        Object.assign(state.setting, data);
        return { count: 1 };
      }),
    },
    postmasterConnection: {
      findUnique: vi.fn(async () => ({ ...state.conn })),
      update: vi.fn(async ({ data }: any) => Object.assign(state.conn, data)),
    },
    broadcast: {
      findUnique: vi.fn(async ({ where }: any) => {
        const b = state.broadcasts.find((x) => x.id === where.id);
        return b ? { ...b } : null;
      }),
      count: vi.fn(async ({ where }: any) => state.broadcasts.filter((b) => matches(b, where)).length),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const hit = state.broadcasts.filter((b) => matches(b, where));
        hit.forEach((b) => Object.assign(b, data));
        return { count: hit.length };
      }),
    },
  },
}));

import { enforcePostmaster } from './postmaster';
import { runScheduledWork } from '@/lib/scheduling/tick';
import { liftSendingStop } from './sending-stop';
import { POST as resume } from '@/app/api/campaigns/[id]/resume/route';

const openPostmaster = () => state.alerts.filter((r) => r.kind === 'postmaster_spam' && r.resolvedAt === null);
const NOW = new Date('2026-12-25T06:00:00Z');

/** A confirmed connection holding the figure for `date`. */
function figure(date: string, rate: number, domain = 'example.com') {
  Object.assign(state.conn, { id: 'default', domain, confirmedAt: new Date('2026-12-01T00:00:00Z'), lastDataDate: date, lastSpamRate: rate });
}

const resumeCampaign = (id: string) =>
  resume(new NextRequest(`https://kit.x.co/api/campaigns/${id}/resume`, { method: 'POST' }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  state.alerts = [];
  state.setting = { id: 'default', fromEmail: 'news@example.com', sendingStoppedAt: null, sendingStoppedReason: null, stoppedForPostmasterDate: null };
  state.conn = { lastActedDate: null };
  state.broadcasts = [];
  sendEmail.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('Postmaster alerts end to end', () => {
  it('keys the alert per figure', async () => {
    figure('2026-12-23', 0.004);
    await enforcePostmaster(NOW);
    expect(openPostmaster().map((r) => r.key)).toEqual(['postmaster_spam:example.com:2026-12-23']);
  });

  it('a lift resolves the banner', async () => {
    figure('2026-12-23', 0.004);
    await enforcePostmaster(NOW);
    expect(openPostmaster()).toHaveLength(1);
    await liftSendingStop('u1', 'a@x.co');
    expect(openPostmaster()).toHaveLength(0);
  });

  it('a re-block on D+1 after a lift emails the admins again', async () => {
    figure('2026-12-23', 0.004);
    await enforcePostmaster(NOW);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    await liftSendingStop('u1', 'a@x.co');

    figure('2026-12-24', 0.004);
    await enforcePostmaster(new Date('2026-12-26T06:00:00Z'));
    expect(state.setting.sendingStoppedAt).toEqual(new Date('2026-12-26T06:00:00Z'));
    expect(openPostmaster().map((r) => r.key)).toEqual(['postmaster_spam:example.com:2026-12-24']);
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  it('a resume resolves the banner once no campaign is still Postmaster-paused', async () => {
    state.broadcasts = [
      { id: 'c1', status: 'SENDING', pausedForPostmasterDate: null },
      { id: 'c2', status: 'SENDING', pausedForPostmasterDate: null },
    ];
    figure('2026-12-23', 0.001);
    await enforcePostmaster(NOW);
    expect(state.broadcasts.every((b) => b.status === 'PAUSED')).toBe(true);
    expect(openPostmaster()).toHaveLength(1);

    expect((await resumeCampaign('c1')).status).toBe(200);
    expect(openPostmaster()).toHaveLength(1); // c2 is still paused for the figure
    expect((await resumeCampaign('c2')).status).toBe(200);
    expect(openPostmaster()).toHaveLength(0);
  });

  it('resuming a campaign paused for another reason leaves the Postmaster banner alone', async () => {
    figure('2026-12-23', 0.001);
    await enforcePostmaster(NOW); // nothing was sending
    expect(openPostmaster()).toHaveLength(1);
    state.broadcasts = [{ id: 'c9', status: 'PAUSED', pausedReason: 'Bounce rate of 3%', pausedForPostmasterDate: null }];
    await resumeCampaign('c9');
    expect(openPostmaster()).toHaveLength(1);
  });

  it('a lift keeps the banner while a campaign is still paused for a Gmail figure', async () => {
    state.broadcasts = [{ id: 'c1', status: 'SENDING', pausedForPostmasterDate: null }];
    figure('2026-12-22', 0.001);
    await enforcePostmaster(NOW);
    state.setting.sendingStoppedAt = new Date('2026-12-25T05:00:00Z');
    state.setting.sendingStoppedReason = 'Bounce rate of 6%';
    await liftSendingStop('u1', 'a@x.co');
    expect(openPostmaster()).toHaveLength(1);
  });

  it('a figure under the limit resolves every open Postmaster alert', async () => {
    figure('2026-12-23', 0.004);
    await enforcePostmaster(NOW);
    figure('2026-12-24', 0.0001);
    await enforcePostmaster(new Date('2026-12-26T06:00:00Z'));
    expect(openPostmaster()).toHaveLength(0);
  });

  it('a From-domain change leaves no orphan alert', async () => {
    figure('2026-12-23', 0.004, 'old.com');
    await enforcePostmaster(NOW);
    expect(openPostmaster().map((r) => r.key)).toEqual(['postmaster_spam:old.com:2026-12-23']);
    // The From address moved to new.com; its first figure is fine.
    figure('2026-12-24', 0.0001, 'new.com');
    await enforcePostmaster(new Date('2026-12-26T06:00:00Z'));
    expect(openPostmaster()).toHaveLength(0);
  });

  it('a stop that is on for an earlier Gmail figure covers the new one and says so', async () => {
    figure('2026-12-23', 0.004);
    await enforcePostmaster(NOW);
    figure('2026-12-24', 0.005);
    await enforcePostmaster(new Date('2026-12-26T06:00:00Z'));
    const latest = state.alerts.find((r) => r.key === 'postmaster_spam:example.com:2026-12-24');
    expect(latest.message).not.toMatch(/another reason/);
    expect(latest.message).toMatch(/still stopped/i);
    expect(state.setting.stoppedForPostmasterDate).toBe('2026-12-24');
    expect(state.conn.lastActedDate).toBe('2026-12-24');
    // The admin lifts once: day 24 is not re-blocked.
    await liftSendingStop('u1', 'a@x.co');
    await enforcePostmaster(new Date('2026-12-26T06:10:00Z'));
    expect(state.setting.sendingStoppedAt).toBeNull();
  });

  it('while a bounce stop is on, a pending block figure is enforced on the next 10-minute tick after the lift', async () => {
    vi.stubGlobal('fetch', fetchSpy);
    state.setting.sendingStoppedAt = new Date('2026-12-25T05:00:00Z');
    state.setting.sendingStoppedReason = 'Bounce rate of 6%';
    figure('2026-12-23', 0.004);
    await enforcePostmaster(NOW); // the 06:00 check: already stopped for another reason
    expect(state.conn.lastActedDate).toBeNull();
    expect(openPostmaster()[0].message).toMatch(/another reason/);

    await liftSendingStop('u1', 'a@x.co'); // the bounce stop is lifted at 14:03
    expect(state.setting.sendingStoppedAt).toBeNull();
    await runScheduledWork(new Date('2026-12-25T14:10:00Z'));
    expect(state.setting.sendingStoppedAt).toEqual(new Date('2026-12-25T14:10:00Z'));
    expect(state.setting.sendingStoppedReason).toMatch(/^Gmail spam rate/);
    expect(state.conn.lastActedDate).toBe('2026-12-23');
    expect(fetchSpy).not.toHaveBeenCalled(); // no Google call outside hour 06
    vi.unstubAllGlobals();
  });
});
