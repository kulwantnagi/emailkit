import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  emailLog: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  emailClick: { create: vi.fn() },
  broadcastRecipient: { findUnique: vi.fn(), update: vi.fn() },
  broadcast: { update: vi.fn() },
  sequenceEmail: { update: vi.fn(), updateMany: vi.fn() },
}));
vi.mock('@/lib/db', () => ({ db }));
const touch = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/engagement', () => ({ touchContactEngagement: touch, wakeContact: vi.fn(async () => {}) }));

import { recordClick, recordOpen } from './outbound';

const SENT = new Date('2026-12-01T10:00:00Z');
const PERSON = { userAgent: 'Mozilla/5.0 Chrome/120', now: SENT.getTime() + 10 * 60_000 };
const SCANNER = { userAgent: 'Mozilla/5.0 Microsoft Office Safelinks', now: SENT.getTime() + 10 * 60_000 };
const TOO_SOON = { userAgent: 'Mozilla/5.0 Chrome/120', now: SENT.getTime() + 30_000 };

const log = (over = {}) => ({
  id: 'log1', openedAt: null, clickedAt: null, origin: 'CAMPAIGN', originId: 'r1', contactId: 'c1', createdAt: SENT, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.emailLog.findUnique.mockResolvedValue(log());
  db.emailLog.updateMany.mockResolvedValue({ count: 1 });
  db.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1', status: 'DELIVERED', openedAt: null, contactId: 'c1' });
});

describe('recordOpen with a signal', () => {
  it('a machine open sets only machineOpenAt', async () => {
    await recordOpen('log1', SCANNER);
    expect(db.emailLog.update).toHaveBeenCalledTimes(1);
    expect(db.emailLog.update).toHaveBeenCalledWith({ where: { id: 'log1' }, data: { machineOpenAt: expect.any(Date) } });
    expect(db.broadcastRecipient.update).not.toHaveBeenCalled();
    expect(db.broadcast.update).not.toHaveBeenCalled();
    expect(touch).not.toHaveBeenCalled();
  });

  it('an open inside the scanner window is a machine open', async () => {
    await recordOpen('log1', TOO_SOON);
    expect(db.emailLog.update).toHaveBeenCalledWith({ where: { id: 'log1' }, data: { machineOpenAt: expect.any(Date) } });
    expect(db.broadcast.update).not.toHaveBeenCalled();
  });

  it('a person open counts as before', async () => {
    await recordOpen('log1', PERSON);
    expect(db.emailLog.update).toHaveBeenCalledWith({ where: { id: 'log1' }, data: { openedAt: expect.any(Date) } });
    expect(db.broadcast.update).toHaveBeenCalledWith({ where: { id: 'b1' }, data: { openedCount: { increment: 1 } } });
    expect(touch).toHaveBeenCalledWith('c1');
  });

  it('no signal keeps the old behaviour', async () => {
    await recordOpen('log1');
    expect(db.emailLog.update).toHaveBeenCalledWith({ where: { id: 'log1' }, data: { openedAt: expect.any(Date) } });
  });
});

describe('recordClick with a signal', () => {
  it('a machine click stores one machine EmailClick and changes nothing else', async () => {
    await recordClick('log1', 'https://example.com/a', SCANNER);
    expect(db.emailClick.create).toHaveBeenCalledTimes(1);
    expect(db.emailClick.create.mock.calls[0][0].data).toMatchObject({ emailLogId: 'log1', url: 'https://example.com/a', machine: true, broadcastId: 'b1' });
    expect(db.emailLog.update).not.toHaveBeenCalled();
    expect(db.emailLog.updateMany).not.toHaveBeenCalled();
    expect(db.broadcast.update).not.toHaveBeenCalled();
    expect(db.broadcastRecipient.update).not.toHaveBeenCalled();
    expect(touch).not.toHaveBeenCalled();
  });

  it('a click inside the scanner window is a machine click', async () => {
    await recordClick('log1', 'https://example.com/a', TOO_SOON);
    expect(db.emailClick.create.mock.calls[0][0].data.machine).toBe(true);
    expect(db.emailLog.updateMany).not.toHaveBeenCalled();
  });

  it('a person click is stored as not machine and counts', async () => {
    await recordClick('log1', 'https://example.com/a', PERSON);
    expect(db.emailClick.create.mock.calls[0][0].data.machine).toBe(false);
    expect(db.broadcast.update).toHaveBeenCalledWith({ where: { id: 'b1' }, data: { clickedCount: { increment: 1 } } });
  });
});

describe('the scanner window starts at delivery when it is known', () => {
  const deliveredAt = new Date(SENT.getTime() + 5 * 60_000);
  // 6 minutes after sending is long past the window, but only 1 minute after delivery.
  const SIGNAL = { userAgent: 'Mozilla/5.0 Chrome/120', now: SENT.getTime() + 6 * 60_000 };

  it('an open soon after delivery is a machine open', async () => {
    db.emailLog.findUnique.mockResolvedValue(log({ deliveredAt }));
    await recordOpen('log1', SIGNAL);
    expect(db.emailLog.update).toHaveBeenCalledWith({ where: { id: 'log1' }, data: { machineOpenAt: expect.any(Date) } });
  });

  it('the same open with no delivery time counts', async () => {
    db.emailLog.findUnique.mockResolvedValue(log({ deliveredAt: null }));
    await recordOpen('log1', SIGNAL);
    expect(db.emailLog.update).toHaveBeenCalledWith({ where: { id: 'log1' }, data: { openedAt: expect.any(Date) } });
  });

  it('a click soon after delivery is a machine click', async () => {
    db.emailLog.findUnique.mockResolvedValue(log({ deliveredAt }));
    await recordClick('log1', 'https://example.com/a', SIGNAL);
    expect(db.emailClick.create.mock.calls[0][0].data).toMatchObject({ machine: true });
  });
});
