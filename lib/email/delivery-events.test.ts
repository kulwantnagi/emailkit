import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    contact: { updateMany: vi.fn() },
    emailLog: { findFirst: vi.fn(), update: vi.fn(), count: vi.fn(), updateMany: vi.fn() },
    broadcastRecipient: { findUnique: vi.fn(), update: vi.fn() },
    broadcast: { update: vi.fn() },
  },
}));
vi.mock('@/lib/contacts/suppression', () => ({ suppress: vi.fn() }));
const health = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/deliverability/campaign-guard', () => ({ checkCampaignHealthQuietly: health }));

import { db } from '@/lib/db';
import { suppress } from '@/lib/contacts/suppression';
import { recordDeliveryEvent, recordDeliveryProblem } from './bounces';

const mocked = db as any;
const base = { email: 'a@x.co', messageId: 'm1' };

beforeEach(() => {
  vi.clearAllMocks();
  mocked.emailLog.findFirst.mockResolvedValue({ id: 'log1', origin: 'CAMPAIGN', originId: 'r1', bouncedAt: null });
  mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
});

const untouched = () => {
  expect(mocked.contact.updateMany).not.toHaveBeenCalled();
  expect(suppress).not.toHaveBeenCalled();
  expect(mocked.broadcast.update).not.toHaveBeenCalled();
  expect(mocked.broadcastRecipient.update).not.toHaveBeenCalled();
  expect(mocked.emailLog.count).not.toHaveBeenCalled();
  expect(health).not.toHaveBeenCalled();
};

describe('recordDeliveryEvent', () => {
  it('keeps the old name', () => {
    expect(recordDeliveryProblem).toBe(recordDeliveryEvent);
  });

  it('delivered sets deliveredAt once', async () => {
    await recordDeliveryEvent({ ...base, kind: 'delivered', reason: 'Delivered', at: '2026-12-01T10:00:00Z' });
    expect(mocked.emailLog.updateMany).toHaveBeenCalledWith({
      where: { id: 'log1', deliveredAt: null },
      data: { deliveredAt: new Date('2026-12-01T10:00:00Z') },
    });
    untouched();
  });

  it('deferred does not count as a soft bounce', async () => {
    await recordDeliveryEvent({ ...base, kind: 'deferred', reason: 'Greylisted' });
    expect(mocked.emailLog.update).toHaveBeenCalledWith({
      where: { id: 'log1' },
      data: { deferredCount: { increment: 1 }, lastDeferralAt: expect.any(Date), lastDeferral: 'Greylisted' },
    });
    // No "Soft bounce" note, which is what the 3-soft-bounce retirement counts.
    expect(JSON.stringify(mocked.emailLog.update.mock.calls)).not.toContain('Soft bounce');
    untouched();
  });

  it('rejected marks the email failed, not bounced', async () => {
    await recordDeliveryEvent({ ...base, kind: 'rejected', reason: 'Bad content' });
    expect(mocked.emailLog.updateMany).toHaveBeenCalledWith({
      where: { id: 'log1', bouncedAt: null },
      data: { status: 'FAILED', error: 'Rejected: Bad content' },
    });
    const data = mocked.emailLog.updateMany.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('bouncedAt');
    untouched();
  });

  it('is a no-op for a missing or unknown messageId', async () => {
    await recordDeliveryEvent({ email: 'a@x.co', kind: 'delivered', reason: 'Delivered' });
    expect(mocked.emailLog.findFirst).not.toHaveBeenCalled();

    mocked.emailLog.findFirst.mockResolvedValue(null);
    for (const kind of ['delivered', 'deferred', 'rejected'] as const) {
      await recordDeliveryEvent({ ...base, kind, reason: 'x' });
    }
    expect(mocked.emailLog.update).not.toHaveBeenCalled();
    expect(mocked.emailLog.updateMany).not.toHaveBeenCalled();
  });

  it('a hard bounce still runs the bounce logic and the campaign health check', async () => {
    mocked.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1' });
    await recordDeliveryEvent({ ...base, kind: 'hard_bounce', reason: 'gone' });
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
    expect(health).toHaveBeenCalledWith('b1');
  });

  describe('bounceKind', () => {
    it('hard bounce stores the kind', async () => {
      await recordDeliveryEvent({ ...base, kind: 'hard_bounce', reason: '550 5.1.1 user unknown' });
      expect(mocked.emailLog.updateMany.mock.calls.at(-1)[0].data.bounceKind).toBe('no_such_user');
    });
    it('a named blocklist is stored as blocklist:<list>', async () => {
      await recordDeliveryEvent({ ...base, kind: 'hard_bounce', reason: 'blocked using zen.spamhaus.org' });
      expect(mocked.emailLog.updateMany.mock.calls.at(-1)[0].data.bounceKind).toBe('blocklist:spamhaus');
    });
    it('an unnamed blocklist is stored as plain blocklist', async () => {
      await recordDeliveryEvent({ ...base, kind: 'hard_bounce', reason: 'your IP is on a blacklist' });
      expect(mocked.emailLog.updateMany.mock.calls.at(-1)[0].data.bounceKind).toBe('blocklist');
    });
    it('soft bounce stores the kind', async () => {
      mocked.emailLog.count.mockResolvedValue(1);
      await recordDeliveryEvent({ ...base, kind: 'soft_bounce', reason: '452 4.2.2 mailbox full' });
      expect(mocked.emailLog.update.mock.calls.at(-1)[0].data.bounceKind).toBe('mailbox_full');
    });
    it('a complaint gets no bounceKind', async () => {
      await recordDeliveryEvent({ ...base, kind: 'complaint', reason: 'Marked as spam' });
      expect(mocked.emailLog.updateMany.mock.calls.at(-1)[0].data.bounceKind).toBeUndefined();
    });
  });
});
