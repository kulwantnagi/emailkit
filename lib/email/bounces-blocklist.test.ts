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
vi.mock('@/lib/deliverability/campaign-guard', () => ({ checkCampaignHealthQuietly: vi.fn() }));
vi.mock('@/lib/deliverability/blocklist', () => ({ checkBlocklist: vi.fn() }));

import { db } from '@/lib/db';
import { checkBlocklist } from '@/lib/deliverability/blocklist';
import { recordDeliveryEvent } from './bounces';

const mocked = db as any;
const check = vi.mocked(checkBlocklist);
const event = (kind: 'hard_bounce' | 'soft_bounce' | 'complaint', reason = '554 blocked using zen.spamhaus.org') => ({
  email: 'a@x.co',
  kind,
  reason,
  messageId: 'm1',
});

beforeEach(() => {
  vi.clearAllMocks();
  check.mockReset();
  mocked.emailLog.findFirst.mockResolvedValue({ id: 'log1', origin: 'CAMPAIGN', originId: 'r1', bouncedAt: null });
  mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
  mocked.emailLog.count.mockResolvedValue(1);
  mocked.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1' });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('bounces that name a blocklist', () => {
  it('checks the list after a hard bounce is recorded', async () => {
    await recordDeliveryEvent(event('hard_bounce'));
    expect(check).toHaveBeenCalledExactlyOnceWith('spamhaus');
    expect(mocked.emailLog.updateMany.mock.invocationCallOrder[0]).toBeLessThan(check.mock.invocationCallOrder[0]);
  });

  it('checks the list after a soft bounce is noted', async () => {
    await recordDeliveryEvent(event('soft_bounce'));
    expect(check).toHaveBeenCalledExactlyOnceWith('spamhaus');
    expect(mocked.emailLog.update.mock.invocationCallOrder[0]).toBeLessThan(check.mock.invocationCallOrder[0]);
  });

  it('does not check for other bounces, unnamed lists, complaints or a bounce already recorded', async () => {
    await recordDeliveryEvent(event('hard_bounce', '550 5.1.1 user unknown'));
    await recordDeliveryEvent(event('hard_bounce', '554 your IP is on our blacklist'));
    await recordDeliveryEvent(event('complaint'));
    mocked.emailLog.updateMany.mockResolvedValue({ count: 0 });
    await recordDeliveryEvent(event('hard_bounce'));
    expect(check).not.toHaveBeenCalled();
  });

  it('still records the bounce when the check fails', async () => {
    check.mockRejectedValue(new Error('database is down'));
    await expect(recordDeliveryEvent(event('hard_bounce'))).resolves.toBeUndefined();
    await expect(recordDeliveryEvent(event('soft_bounce'))).resolves.toBeUndefined();
    expect(mocked.emailLog.updateMany).toHaveBeenCalled();
    expect(mocked.emailLog.update).toHaveBeenCalled();
    expect(mocked.broadcast.update).toHaveBeenCalledWith({ where: { id: 'b1' }, data: { bouncedCount: { increment: 1 } } });
  });
});
