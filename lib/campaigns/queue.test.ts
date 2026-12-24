import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    broadcast: { updateMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    broadcastRecipient: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
    contact: { findMany: vi.fn() },
    emailLog: { findFirst: vi.fn() },
  },
}));
vi.mock('@/lib/email/delivery', () => ({ getEmailSettings: vi.fn() }));
vi.mock('@/lib/email/outbound', () => ({ openOutbox: vi.fn(), recipientFromContact: (c: any) => c }));
vi.mock('@/lib/segments/audience', () => ({
  audienceWhere: vi.fn().mockResolvedValue({}),
  AudienceError: class AudienceError extends Error {},
  SENDABLE_CONTACT: {},
}));
const checkCampaignHealth = vi.fn();
vi.mock('@/lib/deliverability/campaign-guard', () => ({ checkCampaignHealth: (...a: unknown[]) => checkCampaignHealth(...a) }));

import { db } from '@/lib/db';
import { processCampaign } from './queue';

const mocked = db as any;
const contacts = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${from + i}`, email: `c${from + i}@x.co` }));
const outbox = { deliver: vi.fn().mockResolvedValue({ ok: true }) } as any;
const budget = () => ({ remaining: 100, deadline: Date.now() + 60_000 });

beforeEach(() => {
  vi.clearAllMocks();
  mocked.broadcast.updateMany.mockResolvedValue({ count: 1 });
  mocked.broadcast.update.mockResolvedValue({});
  mocked.broadcast.findUnique.mockResolvedValue({
    id: 'b1', subject: 's', htmlContent: 'h', senderName: null, senderEmail: null,
    audienceType: 'ALL', targetTags: '[]', segmentId: null, filterConfig: null, isResend: false, resendParentId: null,
    status: 'SENDING', deliveredCount: 0, failedCount: 0,
  });
  mocked.broadcastRecipient.findMany.mockResolvedValue([]);
  mocked.broadcastRecipient.findFirst.mockResolvedValue(null);
  mocked.broadcastRecipient.create.mockImplementation(async () => ({ id: 'r' }));
  mocked.broadcastRecipient.update.mockResolvedValue({});
  outbox.deliver.mockResolvedValue({ ok: true });
});

describe('processCampaign health check', () => {
  it('checks before each page and stops sending once the campaign is paused', async () => {
    // Page 1 is full (25), the check before page 2 pauses the campaign.
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 25)).mockResolvedValue(contacts(26, 25));
    let status = 'SENDING';
    mocked.broadcast.findUnique.mockImplementation(async (args: any) =>
      args?.select?.status && !args.select.htmlContent
        ? { status, deliveredCount: 0, failedCount: 0 }
        : { id: 'b1', subject: 's', htmlContent: 'h', audienceType: 'ALL', targetTags: '[]', isResend: false, status }
    );
    checkCampaignHealth.mockImplementation(async () => {
      if (checkCampaignHealth.mock.calls.length >= 2) {
        status = 'PAUSED';
        return { level: 'pause' };
      }
      return null;
    });

    const result = await processCampaign('b1', budget(), outbox);

    expect(checkCampaignHealth).toHaveBeenCalledTimes(2);
    expect(outbox.deliver).toHaveBeenCalledTimes(25);
    expect(result).toMatchObject({ sent: 25, finished: false });
    // The closing update records progress and releases the lock but never touches the status.
    const closing = mocked.broadcast.update.mock.calls.at(-1)[0];
    expect(closing.data).toMatchObject({ lockedUntil: null });
    expect(closing.data).not.toHaveProperty('status');
  });

  it('does not mark a campaign that was paused while its last page went out as SENT', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 3)); // short page: the end of the list
    checkCampaignHealth.mockResolvedValue(null);
    mocked.broadcast.findUnique
      .mockResolvedValueOnce({ id: 'b1', subject: 's', htmlContent: 'h', audienceType: 'ALL', targetTags: '[]', isResend: false, status: 'SENDING' }) // load
      .mockResolvedValueOnce({ status: 'SENDING' }) // status check before the page
      .mockResolvedValueOnce({ deliveredCount: 0, failedCount: 0, status: 'PAUSED' }); // totals in finally

    await processCampaign('b1', budget(), outbox);

    const closing = mocked.broadcast.update.mock.calls.at(-1)[0];
    expect(closing.data.status).toBe('PAUSED');
  });
});
