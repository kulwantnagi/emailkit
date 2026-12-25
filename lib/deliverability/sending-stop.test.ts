import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    emailSetting: { findUnique: vi.fn(), updateMany: vi.fn() },
    emailLog: { groupBy: vi.fn(), count: vi.fn() },
    broadcast: { count: vi.fn(async () => 0) },
  },
}));
vi.mock('./alerts', () => ({ raiseAlert: vi.fn(), resolveAlert: vi.fn(), resolveAlertsOfKind: vi.fn() }));
vi.mock('@/lib/audit/audit-logger', () => ({ logAuditEvent: vi.fn() }));

import { db } from '@/lib/db';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { raiseAlert, resolveAlert } from './alerts';
import { evaluateSendingStop, instanceCounts, liftSendingStop, sendingStopped, stopSending } from './sending-stop';

const mocked = db as any;
const NOW = new Date('2026-12-24T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function setting(o: Record<string, unknown> = {}) {
  mocked.emailSetting.findUnique.mockResolvedValue({
    sendingStoppedAt: null,
    sendingStoppedReason: null,
    sendingStopLiftedAt: null,
    ...o,
  });
}

/** status counts as groupBy returns them */
function logs(byStatus: Record<string, number>, unsubscribed = 0) {
  mocked.emailLog.groupBy.mockResolvedValue(
    Object.entries(byStatus).map(([status, n]) => ({ status, _count: { _all: n } }))
  );
  mocked.emailLog.count.mockImplementation(async (args: any) => (args.where.refusedAt ? 0 : unsubscribed));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocked.emailSetting.updateMany.mockResolvedValue({ count: 1 });
  setting();
});

describe('instanceCounts', () => {
  it('counts SENT, BOUNCED and COMPLAINED as sent, over the last 7 days', async () => {
    logs({ SENT: 90, BOUNCED: 8, COMPLAINED: 2, FAILED: 5, QUEUED: 3 }, 4);
    const counts = await instanceCounts(7, NOW);
    expect(counts).toEqual({ sent: 100, bounced: 8, complained: 2, refused: 0, unsubscribed: 4 });
    const where = mocked.emailLog.groupBy.mock.calls[0][0].where;
    expect(where.createdAt.gte.getTime()).toBe(NOW.getTime() - 7 * DAY);
  });
});

describe('instanceCounts and refusals', () => {
  it('splits BOUNCED by refusedAt: refusals are not bounces', async () => {
    mocked.emailLog.groupBy.mockResolvedValue([{ status: 'SENT', _count: { _all: 90 } }, { status: 'BOUNCED', _count: { _all: 7 } }]);
    mocked.emailLog.count.mockImplementation(async (args: any) => (args.where.refusedAt ? 3 : 0));
    const counts = await instanceCounts(7, NOW);
    expect(mocked.emailLog.groupBy.mock.calls[0][0].where.refusedAt).toBeNull();
    expect(counts).toEqual({ sent: 100, bounced: 7, complained: 0, refused: 3, unsubscribed: 0 });
  });
});

describe('evaluateSendingStop', () => {
  it('stops past 5% bounces over 7 days', async () => {
    logs({ SENT: 90, BOUNCED: 10 });
    const verdict = await evaluateSendingStop(NOW);
    expect(verdict).toMatchObject({ level: 'block', metric: 'bounce' });
    const call = mocked.emailSetting.updateMany.mock.calls[0][0];
    expect(call.where).toMatchObject({ id: 'default', sendingStoppedAt: null });
    expect(call.data.sendingStoppedAt).toEqual(NOW);
    expect(call.data.sendingStoppedReason).toMatch(/Bounce rate of 10\.00%/);
    expect(raiseAlert).toHaveBeenCalledWith('sending_stopped', 'sending_stopped', expect.stringContaining('Bounce rate'));
  });

  it('does nothing while rates are under the block level', async () => {
    logs({ SENT: 990, BOUNCED: 10 });
    expect(await evaluateSendingStop(NOW)).toBeNull();
    expect(mocked.emailSetting.updateMany).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
  });

  it('does not stop twice', async () => {
    setting({ sendingStoppedAt: new Date('2026-12-24T11:00:00Z'), sendingStoppedReason: 'x' });
    logs({ SENT: 90, BOUNCED: 10 });
    await evaluateSendingStop(NOW);
    expect(mocked.emailSetting.updateMany).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
  });

  it('raises no alert when another tick set the stop first', async () => {
    logs({ SENT: 90, BOUNCED: 10 });
    mocked.emailSetting.updateMany.mockResolvedValue({ count: 0 });
    await evaluateSendingStop(NOW);
    expect(raiseAlert).not.toHaveBeenCalled();
  });

  it('lift ignores counts from before it', async () => {
    const lifted = new Date(NOW.getTime() - 2 * DAY);
    setting({ sendingStopLiftedAt: lifted });
    logs({ SENT: 90, BOUNCED: 10 });
    await evaluateSendingStop(NOW);
    const where = mocked.emailLog.groupBy.mock.calls[0][0].where;
    expect(where.createdAt.gte.getTime()).toBe(lifted.getTime());
  });

  it('an old lift does not narrow the 7-day window', async () => {
    setting({ sendingStopLiftedAt: new Date(NOW.getTime() - 30 * DAY) });
    logs({ SENT: 10 });
    await evaluateSendingStop(NOW);
    const where = mocked.emailLog.groupBy.mock.calls[0][0].where;
    expect(where.createdAt.gte.getTime()).toBe(NOW.getTime() - 7 * DAY);
  });
});

describe('sendingStopped', () => {
  it('reads the setting', async () => {
    setting({ sendingStoppedAt: NOW, sendingStoppedReason: 'Bounce rate of 6.00% (limit 5.00%)' });
    expect(await sendingStopped()).toEqual({ stopped: true, reason: 'Bounce rate of 6.00% (limit 5.00%)' });
    setting();
    expect(await sendingStopped()).toEqual({ stopped: false, reason: null });
    mocked.emailSetting.findUnique.mockResolvedValue(null);
    expect(await sendingStopped()).toEqual({ stopped: false, reason: null });
  });
});

describe('liftSendingStop', () => {
  it('clears the stop, records the lift time, audits and resolves the alert', async () => {
    await liftSendingStop('u1', 'a@x.co');
    const call = mocked.emailSetting.updateMany.mock.calls[0][0];
    expect(call.where.id).toBe('default');
    expect(call.data).toMatchObject({ sendingStoppedAt: null, sendingStoppedReason: null });
    expect(call.data.sendingStopLiftedAt).toBeInstanceOf(Date);
    expect(logAuditEvent).toHaveBeenCalledWith(expect.objectContaining({ action: 'SENDING_STOP_LIFTED', actorId: 'u1', actorEmail: 'a@x.co' }));
    expect(resolveAlert).toHaveBeenCalledWith('sending_stopped');
  });
});

describe('stopSending', () => {
  it('sets the stop with the reason only when it is off', async () => {
    await expect(stopSending('Gmail spam rate of 0.40% (limit 0.30%)', NOW)).resolves.toBe(true);
    expect(mocked.emailSetting.updateMany).toHaveBeenCalledWith({
      where: { id: 'default', sendingStoppedAt: null },
      data: { sendingStoppedAt: NOW, sendingStoppedReason: 'Gmail spam rate of 0.40% (limit 0.30%)' },
    });
    mocked.emailSetting.updateMany.mockResolvedValue({ count: 0 });
    await expect(stopSending('again', NOW)).resolves.toBe(false);
  });
});

describe('stopSending for a Postmaster figure', () => {
  it('records the figure date with the stop', async () => {
    await stopSending('Gmail spam rate of 0.40% (limit 0.30%)', NOW, '2026-12-23');
    expect(mocked.emailSetting.updateMany).toHaveBeenCalledWith({
      where: { id: 'default', sendingStoppedAt: null },
      data: { sendingStoppedAt: NOW, sendingStoppedReason: 'Gmail spam rate of 0.40% (limit 0.30%)', stoppedForPostmasterDate: '2026-12-23' },
    });
  });

  it('a lift keeps the figure date', async () => {
    await liftSendingStop('u1');
    expect(mocked.emailSetting.updateMany.mock.calls[0][0].data).not.toHaveProperty('stoppedForPostmasterDate');
  });
});
