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
