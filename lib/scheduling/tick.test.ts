import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/sequences-processor', () => ({ processDueSequences: vi.fn(async () => 0) }));
vi.mock('@/lib/workflows/executor', () => ({ resumeDueWorkflowRuns: vi.fn(async () => 0) }));
vi.mock('@/lib/campaigns/queue', () => ({ processDueCampaigns: vi.fn(async () => 0) }));
const stop = vi.hoisted(() => vi.fn(async () => null));
vi.mock('@/lib/deliverability/sending-stop', () => ({ evaluateSendingStop: stop }));
const cleanup = vi.hoisted(() => vi.fn(async () => null));
vi.mock('@/lib/deliverability/cleanup', () => ({ runDailyCleanup: cleanup }));
vi.mock('@/lib/http/rate-limit', () => ({ pruneRateLimits: vi.fn(async () => {}) }));
vi.mock('@/lib/email/retention', () => ({ pruneOldSendLogs: vi.fn(async () => {}) }));
const check = vi.hoisted(() => vi.fn(async () => {}));
const enforce = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/deliverability/postmaster', () => ({ runPostmasterCheck: check, enforcePostmaster: enforce }));

const held = vi.hoisted(() => vi.fn(async () => 0));
const rates = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/deliverability/signup-health', () => ({ sendHeldConfirmations: held, checkConfirmationRates: rates }));

const sweep = vi.hoisted(() => vi.fn(async () => null));
const recheck = vi.hoisted(() => vi.fn(async () => null));
vi.mock('@/lib/deliverability/dead-mailboxes', () => ({ runDailySweep: sweep, runWeeklyRecheck: recheck }));

import { runScheduledWork } from './tick';

beforeEach(() => vi.clearAllMocks());

describe('runScheduledWork and Postmaster', () => {
  it('offers the Postmaster check on every tick in UTC hour 06 only', async () => {
    await runScheduledWork(new Date('2026-12-25T06:00:00Z'));
    await runScheduledWork(new Date('2026-12-25T06:37:00Z'));
    expect(check).toHaveBeenCalledTimes(2);
    await runScheduledWork(new Date('2026-12-25T05:59:00Z'));
    await runScheduledWork(new Date('2026-12-25T07:00:00Z'));
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('a failing check never breaks the tick', async () => {
    check.mockRejectedValueOnce(new Error('boom'));
    await expect(runScheduledWork(new Date('2026-12-25T06:00:00Z'))).resolves.toMatchObject({ campaigns: 0 });
  });
});

describe('runScheduledWork enforces a stored Postmaster figure every 10 minutes', () => {
  it('enforces on every 10-minute tick outside hour 06, without reading Google', async () => {
    await runScheduledWork(new Date('2026-12-25T14:10:00Z'));
    await runScheduledWork(new Date('2026-12-25T14:20:00Z'));
    await runScheduledWork(new Date('2026-12-25T14:23:00Z'));
    expect(enforce).toHaveBeenCalledTimes(2);
    expect(enforce).toHaveBeenCalledWith(new Date('2026-12-25T14:10:00Z'));
    expect(check).not.toHaveBeenCalled(); // no Google call outside hour 06
  });

  it('in hour 06 the daily check enforces, so the figure is not enforced twice', async () => {
    await runScheduledWork(new Date('2026-12-25T06:10:00Z'));
    expect(check).toHaveBeenCalledTimes(1);
    expect(enforce).not.toHaveBeenCalled();
  });

  it('a failing enforcement never breaks the tick', async () => {
    enforce.mockRejectedValueOnce(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(runScheduledWork(new Date('2026-12-25T14:10:00Z'))).resolves.toMatchObject({ campaigns: 0 });
  });
});

describe('runScheduledWork and signup health', () => {
  // Local times: the hourly gate reads the local minute.
  it('sends held confirmations every tick and checks confirm rates hourly', async () => {
    await runScheduledWork(new Date(2026, 11, 25, 14, 0));
    await runScheduledWork(new Date(2026, 11, 25, 14, 1));
    expect(held).toHaveBeenCalledTimes(2);
    expect(rates).toHaveBeenCalledTimes(1);
  });

  it('a failure in either never breaks the tick', async () => {
    held.mockRejectedValueOnce(new Error('boom'));
    rates.mockRejectedValueOnce(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(runScheduledWork(new Date(2026, 11, 25, 14, 0))).resolves.toMatchObject({ campaigns: 0 });
  });
});

describe('runScheduledWork and dead mailboxes', () => {
  it('offers both runs on every tick, and a failure in one stops neither the other nor the tick', async () => {
    sweep.mockRejectedValueOnce(new Error('boom'));
    recheck.mockRejectedValueOnce(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const now = new Date('2026-12-27T04:00:00Z');
    await expect(runScheduledWork(now)).resolves.toMatchObject({ campaigns: 0 });
    expect(sweep).toHaveBeenCalledWith(now);
    expect(recheck).toHaveBeenCalledWith(now);
  });
});

describe('runScheduledWork order', () => {
  it('applies both stops before the list-quality sends, with dead mailboxes last', async () => {
    await runScheduledWork(new Date(2026, 11, 26, 14, 10));
    // 14:10 local is outside UTC hour 06 in the zones this runs in, so the stored figure is enforced.
    const order = [stop, enforce, cleanup, held, sweep, recheck].map((f) => f.mock.invocationCallOrder[0]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
