import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'admin' } })) }));
vi.mock('@/lib/db', () => ({ db: { broadcast: { create: vi.fn() }, contact: { count: vi.fn() } } }));
vi.mock('@/lib/segments/audience', () => ({ audienceWhere: vi.fn(), AudienceError: class AudienceError extends Error {} }));
vi.mock('@/lib/campaigns/queue', () => ({ planCampaignBatch: vi.fn(async () => ({ size: 40, spacingMs: 0 })), parseScheduledAt: vi.fn(() => null), processCampaign: vi.fn() }));
const checkDraft = vi.fn();
vi.mock('@/lib/deliverability/presend-context', () => ({ checkDraft: (...args: unknown[]) => checkDraft(...args) }));
vi.mock('@/lib/email/delivery', () => ({ getEmailSettings: vi.fn(async () => ({ companyAddress: '1 Main St' })) }));
const sendingStopped = vi.fn();
vi.mock('@/lib/deliverability/sending-stop', async (original) => ({
  ...(await original<typeof import('@/lib/deliverability/sending-stop')>()),
  sendingStopped: () => sendingStopped(),
}));

import { db } from '@/lib/db';
import { POST } from './route';

beforeEach(() => {
  vi.clearAllMocks();
  checkDraft.mockResolvedValue([]);
});

const post = (scheduledAt?: string) =>
  POST(
    new NextRequest('https://kit.x.co/api/campaigns/send', {
      method: 'POST',
      body: JSON.stringify({ subject: 's', htmlContent: '<p>x</p>', scheduledAt }),
    }),
    {} as any
  );

describe('POST /api/campaigns/send', () => {
  it('send route refuses while stopped', async () => {
    sendingStopped.mockResolvedValue({ stopped: true, reason: 'Bounce rate of 6.00% (limit 5.00%)' });
    const res = await post();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe(
      'Sending is stopped: Bounce rate of 6.00% (limit 5.00%). An admin can lift the stop in Settings → Delivery.'
    );
    expect((db as any).broadcast.create).not.toHaveBeenCalled();
  });

  it('still lets a campaign be scheduled for later while stopped', async () => {
    sendingStopped.mockResolvedValue({ stopped: true, reason: 'r' });
    const queue = await import('@/lib/campaigns/queue');
    (queue.parseScheduledAt as any).mockReturnValue(new Date(Date.now() + 3_600_000));
    (db as any).contact.count.mockResolvedValue(3);
    (db as any).broadcast.create.mockResolvedValue({ id: 'b1', status: 'SCHEDULED' });
    const res = await post('2027-01-01T00:00:00Z');
    expect(res.status).toBe(200);
    expect(queue.processCampaign).not.toHaveBeenCalled();
  });

  for (const [when, scheduledAt] of [['now', null], ['later', new Date(Date.now() + 3_600_000)]] as const) {
    it(`refuses a send ${when} with a blocking check`, async () => {
      sendingStopped.mockResolvedValue({ stopped: false });
      const queue = await import('@/lib/campaigns/queue');
      (queue.parseScheduledAt as any).mockReturnValue(scheduledAt);
      (db as any).contact.count.mockResolvedValue(3);
      const checks = [{ id: 'size', severity: 'block', message: 'Too large' }];
      checkDraft.mockResolvedValue(checks);
      const res = await post();
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ success: false, error: 'Fix the blocking checks before sending', checks });
      expect((db as any).broadcast.create).not.toHaveBeenCalled();
    });
  }

  it('turns a non-string preview text or From address into text instead of failing', async () => {
    sendingStopped.mockResolvedValue({ stopped: false });
    (db as any).contact.count.mockResolvedValue(1);
    checkDraft.mockResolvedValue([{ id: 'size', severity: 'block', message: 'm' }]);
    const res = await POST(
      new NextRequest('https://kit.x.co/api/campaigns/send', {
        method: 'POST',
        body: JSON.stringify({ subject: 's', htmlContent: '<p>x</p>', previewText: 5, senderEmail: 7 }),
      }),
      {} as any
    );
    expect(res.status).toBe(422);
    expect(checkDraft.mock.calls[0][0]).toMatchObject({ previewText: '5', fromEmail: '7' });
  });

  it('sends when there are only warnings', async () => {
    sendingStopped.mockResolvedValue({ stopped: false });
    const queue = await import('@/lib/campaigns/queue');
    (queue.parseScheduledAt as any).mockReturnValue(null);
    (queue.processCampaign as any).mockResolvedValue({ sent: 1, finished: true });
    (db as any).contact.count.mockResolvedValue(1);
    (db as any).broadcast.create.mockResolvedValue({ id: 'b1', status: 'SENDING' });
    checkDraft.mockResolvedValue([{ id: 'preview_missing', severity: 'warn', message: 'm' }]);
    expect((await post()).status).toBe(200);
  });
});
