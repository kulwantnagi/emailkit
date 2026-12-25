import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    contact: { updateMany: vi.fn() },
    emailLog: { updateMany: vi.fn(), findUnique: vi.fn() },
    broadcastRecipient: { findUnique: vi.fn() },
    broadcast: { update: vi.fn() },
  },
}));
const check = vi.fn();
vi.mock('@/lib/deliverability/campaign-guard', () => ({ checkCampaignHealthQuietly: (...a: unknown[]) => check(...a) }));

import { db } from '@/lib/db';
import { unsubscribeAddress } from './unsubscribe';

const mocked = db as any;

beforeEach(() => {
  vi.clearAllMocks();
  mocked.contact.updateMany.mockResolvedValue({ count: 1 });
  mocked.emailLog.updateMany.mockResolvedValue({ count: 1 });
  mocked.emailLog.findUnique.mockResolvedValue({ origin: 'CAMPAIGN', originId: 'r1' });
  mocked.broadcastRecipient.findUnique.mockResolvedValue({ broadcastId: 'b1' });
});

describe('unsubscribeAddress and campaign health', () => {
  it('checks the campaign the unsubscribe came from', async () => {
    await unsubscribeAddress('a@x.co', { trackingId: 'log1' });
    expect(mocked.broadcast.update).toHaveBeenCalled();
    expect(check).toHaveBeenCalledWith('b1');
  });

  it('checks nothing when the link does not say which email it came from', async () => {
    await unsubscribeAddress('a@x.co');
    expect(check).not.toHaveBeenCalled();
  });
});
