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
import { suppress } from '@/lib/contacts/suppression';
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
  it.each(['hard_bounce', 'soft_bounce'] as const)('records a %s as a refusal, then checks the list', async (kind) => {
    await recordDeliveryEvent(event(kind));
    const data = mocked.emailLog.updateMany.mock.calls[0][0].data;
    expect(data).toMatchObject({ status: 'BOUNCED', bounceKind: 'blocklist:spamhaus' });
    expect(data.refusedAt).toBeInstanceOf(Date);
    expect(data.bouncedAt).toBe(data.refusedAt);
    expect(check).toHaveBeenCalledExactlyOnceWith('spamhaus');
    expect(mocked.emailLog.updateMany.mock.invocationCallOrder[0]).toBeLessThan(check.mock.invocationCallOrder[0]);
  });

  it.each(['hard_bounce', 'soft_bounce'] as const)('a blocklist bounce does not suppress the contact (%s)', async (kind) => {
    await recordDeliveryEvent(event(kind));
    await recordDeliveryEvent(event(kind, '554 your IP is on our blacklist'));
    expect(suppress).not.toHaveBeenCalled();
    expect(mocked.contact.updateMany).not.toHaveBeenCalled();
    expect(mocked.broadcast.update).not.toHaveBeenCalled();
    expect(mocked.broadcastRecipient.update).not.toHaveBeenCalled();
  });

  it('a blocklist bounce with a mailbox-gone signal still hard-bounces', async () => {
    await recordDeliveryEvent(event('hard_bounce', '550 5.1.1 user unknown; also listed at spamhaus'));
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
    expect(mocked.emailLog.updateMany.mock.calls[0][0].data.refusedAt).toBeUndefined();
    expect(mocked.broadcast.update).toHaveBeenCalledWith({ where: { id: 'b1' }, data: { bouncedCount: { increment: 1 } } });
    expect(check).toHaveBeenCalledExactlyOnceWith('spamhaus');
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
    expect(mocked.emailLog.updateMany).toHaveBeenCalledTimes(2);
  });
});

describe('SES bounce subtypes', () => {
  it('a dead mailbox echoed in the text is suppressed, not taken for a blocklist refusal', async () => {
    await recordDeliveryEvent(event('hard_bounce', '550 <jane@absorbshealth.com> mailbox unavailable'));
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
    const data = mocked.emailLog.updateMany.mock.calls[0][0].data;
    expect(data).toMatchObject({ status: 'BOUNCED', bounceKind: 'no_such_user' });
    expect(data.refusedAt).toBeUndefined();
    expect(check).not.toHaveBeenCalled();
  });

  it.each(['Permanent/NoEmail', 'Permanent/Suppressed'])('%s is never a refusal, even with spam or blocklist wording', async (subtype) => {
    for (const reason of ['550 5.7.1 message considered spam', '554 blocked using zen.spamhaus.org']) {
      vi.clearAllMocks();
      mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
      await recordDeliveryEvent({ ...event('hard_bounce', reason), subtype });
      expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
      const data = mocked.emailLog.updateMany.mock.calls[0][0].data;
      expect(data.status).toBe('BOUNCED');
      expect(data.refusedAt).toBeUndefined();
      expect(data.bounceKind).not.toMatch(/^(unsolicited|blocklist)/);
      expect(mocked.broadcast.update).toHaveBeenCalledWith({ where: { id: 'b1' }, data: { bouncedCount: { increment: 1 } } });
      expect(check).not.toHaveBeenCalled();
    }
  });

  it('Permanent/General with spam wording and no mailbox-gone signal is still a refusal', async () => {
    await recordDeliveryEvent({ ...event('hard_bounce', '550 5.7.1 message considered spam'), subtype: 'Permanent/General' });
    expect(suppress).not.toHaveBeenCalled();
    expect(mocked.emailLog.updateMany.mock.calls[0][0].data.refusedAt).toBeInstanceOf(Date);
  });

  it('Permanent/General with a mailbox-gone signal hard-bounces as usual', async () => {
    await recordDeliveryEvent({ ...event('hard_bounce', '550 5.1.1 user unknown - considered spam'), subtype: 'Permanent/General' });
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
    expect(mocked.emailLog.updateMany.mock.calls[0][0].data.refusedAt).toBeUndefined();
  });
});
