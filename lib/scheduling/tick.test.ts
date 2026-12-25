import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/sequences-processor', () => ({ processDueSequences: vi.fn(async () => 0) }));
vi.mock('@/lib/workflows/executor', () => ({ resumeDueWorkflowRuns: vi.fn(async () => 0) }));
vi.mock('@/lib/campaigns/queue', () => ({ processDueCampaigns: vi.fn(async () => 0) }));
vi.mock('@/lib/deliverability/sending-stop', () => ({ evaluateSendingStop: vi.fn(async () => null) }));
vi.mock('@/lib/http/rate-limit', () => ({ pruneRateLimits: vi.fn(async () => {}) }));
vi.mock('@/lib/email/retention', () => ({ pruneOldSendLogs: vi.fn(async () => {}) }));
const check = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/deliverability/postmaster', () => ({ runPostmasterCheck: check }));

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
