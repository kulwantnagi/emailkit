import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    contact: { updateMany: vi.fn() },
    emailLog: { findFirst: vi.fn(), updateMany: vi.fn() },
    broadcastRecipient: { findUnique: vi.fn(), update: vi.fn() },
    broadcast: { update: vi.fn() },
  },
}));
vi.mock('@/lib/contacts/suppression', () => ({ suppress: vi.fn() }));
const check = vi.fn();
vi.mock('@/lib/deliverability/campaign-guard', () => ({ checkCampaignHealthQuietly: (...a: unknown[]) => check(...a) }));

import { db } from '@/lib/db';
import { recordDeliveryProblem } from './bounces';

const mocked = db as any;

beforeEach(() => {
  vi.clearAllMocks();
  mocked.emailLog.findFirst.mockResolvedValue({ id: 'log1', origin: 'CAMPAIGN', originId: 'r1', bouncedAt: null });
  mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
  mocked.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1' });
});

describe('recordDeliveryProblem and campaign health', () => {
  it('checks the campaign behind a bounced email', async () => {
    await recordDeliveryProblem({ email: 'a@x.co', kind: 'hard_bounce', reason: 'Bounced', messageId: 'm1' });
    expect(check).toHaveBeenCalledWith('b1');
  });

  it('checks the campaign behind a complaint', async () => {
    await recordDeliveryProblem({ email: 'a@x.co', kind: 'complaint', reason: 'Spam', messageId: 'm1' });
    expect(check).toHaveBeenCalledWith('b1');
  });

  it('does not check anything for an email that is not part of a campaign', async () => {
    mocked.emailLog.findFirst.mockResolvedValue({ id: 'log1', origin: 'SEQUENCE', originId: 's1', bouncedAt: null });
    await recordDeliveryProblem({ email: 'a@x.co', kind: 'hard_bounce', reason: 'Bounced', messageId: 'm1' });
    expect(check).not.toHaveBeenCalled();
  });
});
