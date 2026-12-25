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
vi.mock('@/lib/deliverability/blocklist', () => ({ checkBlocklist: vi.fn() }));
const check = vi.fn();
vi.mock('@/lib/deliverability/campaign-guard', () => ({ checkCampaignHealthQuietly: (...a: unknown[]) => check(...a) }));

import { db } from '@/lib/db';
import { suppress } from '@/lib/contacts/suppression';
import { recordDeliveryProblem, SOFT_BOUNCE_LIMIT, softBounceLimitReached } from './bounces';

const mocked = db as any;
const soft = { email: 'a@x.co', kind: 'soft_bounce' as const, reason: 'MailboxFull', messageId: 'm1' };

beforeEach(() => {
  vi.clearAllMocks();
  mocked.emailLog.findFirst.mockResolvedValue({ id: 'log1', origin: 'CAMPAIGN', originId: 'r1', bouncedAt: null });
});

describe('softBounceLimitReached', () => {
  it('gives up after three soft bounces', () => {
    expect(SOFT_BOUNCE_LIMIT).toBe(3);
    expect(softBounceLimitReached(2)).toBe(false);
    expect(softBounceLimitReached(3)).toBe(true);
  });
});

describe('recordDeliveryProblem with soft bounces', () => {
  it('only notes the email while the address has soft-bounced fewer than three times', async () => {
    mocked.emailLog.count.mockResolvedValue(2);
    await recordDeliveryProblem(soft);

    expect(mocked.emailLog.update).toHaveBeenCalledWith({ where: { id: 'log1' }, data: { error: 'Soft bounce: MailboxFull', bounceKind: 'mailbox_full' } });
    expect(mocked.contact.updateMany).not.toHaveBeenCalled();
    expect(suppress).not.toHaveBeenCalled();
  });

  it('marks the contact bounced and suppresses the address on the third soft bounce in 30 days', async () => {
    mocked.emailLog.count.mockResolvedValue(3);
    const before = Date.now();
    await recordDeliveryProblem(soft);

    const where = mocked.emailLog.count.mock.calls[0][0].where;
    expect(where).toMatchObject({ toEmail: 'a@x.co', bouncedAt: null, error: { startsWith: 'Soft bounce' } });
    const days = (before - where.createdAt.gte.getTime()) / 86_400_000;
    expect(Math.round(days)).toBe(30);

    expect(mocked.contact.updateMany).toHaveBeenCalledWith({
      where: { email: 'a@x.co', status: { not: 'BOUNCED' } },
      data: { status: 'BOUNCED' },
    });
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
    // A soft bounce is not counted against the campaign as a bounce.
    expect(mocked.broadcast.update).not.toHaveBeenCalled();
  });

  it('ignores a soft bounce for an email it cannot find', async () => {
    mocked.emailLog.findFirst.mockResolvedValue(null);
    await recordDeliveryProblem(soft);
    expect(mocked.emailLog.count).not.toHaveBeenCalled();
    expect(suppress).not.toHaveBeenCalled();
  });

  it('still suppresses a hard bounce straight away', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    await recordDeliveryProblem({ ...soft, kind: 'hard_bounce' });
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
    expect(mocked.emailLog.count).not.toHaveBeenCalled();
  });
});

describe('recordDeliveryProblem with an inbox refusal (unsolicited)', () => {
  const refusal = 'Refused as unsolicited: 550 5.7.1 message considered spam';

  it('unsolicited refusal does not retire the address', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    mocked.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1' });
    mocked.emailLog.count.mockResolvedValue(1);
    await recordDeliveryProblem({ ...soft, kind: 'soft_bounce', reason: refusal });
    // Only the refusal count is looked at, never the soft-bounce count.
    expect(mocked.emailLog.count.mock.calls[0][0].where.error).toBeUndefined();
    expect(mocked.contact.updateMany).not.toHaveBeenCalled();
    expect(suppress).not.toHaveBeenCalled();
  });

  it('a hard unsolicited bounce does not suppress the address', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    mocked.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1' });
    mocked.emailLog.count.mockResolvedValue(1);
    await recordDeliveryProblem({ ...soft, kind: 'hard_bounce', reason: refusal });
    expect(mocked.contact.updateMany).not.toHaveBeenCalled();
    expect(suppress).not.toHaveBeenCalled();
    const data = mocked.emailLog.updateMany.mock.calls[0][0].data;
    expect(data).toMatchObject({ status: 'BOUNCED', bounceKind: 'unsolicited' });
    expect(data.refusedAt).toBeInstanceOf(Date);
    expect(data.bouncedAt).toBeInstanceOf(Date);
    // Not a mailbox problem: the recipient and the campaign's bounce count are untouched, but health is checked.
    expect(mocked.broadcastRecipient.update).not.toHaveBeenCalled();
    expect(mocked.broadcast.update).not.toHaveBeenCalled();
    expect(check).toHaveBeenCalledWith('b1');
  });

  it('a soft unsolicited bounce is recorded as a refusal on the email', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    mocked.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1' });
    await recordDeliveryProblem({ ...soft, kind: 'soft_bounce', reason: refusal });
    expect(mocked.emailLog.updateMany.mock.calls[0][0].data).toMatchObject({ status: 'BOUNCED', bounceKind: 'unsolicited' });
    expect(mocked.emailLog.update).not.toHaveBeenCalled();
    expect(check).toHaveBeenCalledWith('b1');
  });

  it('earlier unsolicited soft bounces do not count toward retirement', async () => {
    mocked.emailLog.count.mockResolvedValue(0);
    await recordDeliveryProblem(soft);
    const where = mocked.emailLog.count.mock.calls[0][0].where;
    expect(where.refusedAt).toBeNull();
    expect(where.OR).toEqual([{ bounceKind: null }, { bounceKind: { not: 'unsolicited' } }]);
  });

  it('hard bounce saying the mailbox does not exist is not a refusal, even with spam wording', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    mocked.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1' });
    await recordDeliveryProblem({ ...soft, kind: 'hard_bounce', reason: '550 5.1.1 user unknown - message considered spam' });
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
    const data = mocked.emailLog.updateMany.mock.calls[0][0].data;
    expect(data.refusedAt).toBeUndefined();
    expect(data.status).toBe('BOUNCED');
  });

  it('two refusals do not retire', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    mocked.emailLog.count.mockResolvedValue(2);
    await recordDeliveryProblem({ ...soft, reason: refusal });
    expect(suppress).not.toHaveBeenCalled();
    expect(mocked.contact.updateMany).not.toHaveBeenCalled();
  });

  it('third refusal within the window retires the address', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    mocked.emailLog.count.mockResolvedValue(3);
    await recordDeliveryProblem({ ...soft, reason: refusal });
    const where = mocked.emailLog.count.mock.calls[0][0].where;
    expect(where).toMatchObject({ toEmail: 'a@x.co', refusedAt: { not: null }, bounceKind: 'unsolicited' });
    expect(Math.round((Date.now() - where.createdAt.gte.getTime()) / 86_400_000)).toBe(30);
    expect(mocked.contact.updateMany).toHaveBeenCalledWith({ where: { email: 'a@x.co', status: { not: 'BOUNCED' } }, data: { status: 'BOUNCED' } });
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
  });

  it('3 unsolicited refusals retire the address and leave a note on why', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    mocked.emailLog.count.mockResolvedValue(3);
    await recordDeliveryProblem({ ...soft, kind: 'hard_bounce', reason: refusal });
    expect(suppress).toHaveBeenCalledWith('a@x.co', 'BOUNCED');
    const notes = mocked.emailLog.updateMany.mock.calls.map((c: any) => c[0]);
    const note = notes.find((c: any) => c.where.id === 'log1' && !('bouncedAt' in c.where));
    expect(note.data.error).toMatch(/^Bounced: Address retired after 3 spam refusals in 30 days\. /);
    expect(note.data.error).toContain('550 5.7.1 message considered spam');
  });

  it('4 blocklist refusals in 30 days do not retire the address', async () => {
    mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
    mocked.emailLog.count.mockResolvedValue(4); // even if every one of them were counted
    for (let i = 0; i < 4; i++) {
      await recordDeliveryProblem({ ...soft, kind: 'hard_bounce', messageId: `m${i}`, reason: '554 5.7.1 blocked using zen.spamhaus.org' });
    }
    // Each is still recorded as a refusal on its email.
    const claims = mocked.emailLog.updateMany.mock.calls.filter((c: any) => 'bouncedAt' in c[0].where);
    expect(claims).toHaveLength(4);
    for (const [arg] of claims) {
      expect(arg.data).toMatchObject({ status: 'BOUNCED', bounceKind: 'blocklist:spamhaus' });
      expect(arg.data.refusedAt).toBeInstanceOf(Date);
      expect(arg.data.bouncedAt).toBeInstanceOf(Date);
    }
    expect(suppress).not.toHaveBeenCalled();
    expect(mocked.contact.updateMany).not.toHaveBeenCalled();
  });
});
