import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'admin' } })) }));
vi.mock('@/lib/db', () => ({ db: { broadcast: { create: vi.fn() }, contact: { count: vi.fn() } } }));
vi.mock('@/lib/segments/audience', () => ({ audienceWhere: vi.fn(), AudienceError: class AudienceError extends Error {} }));
vi.mock('@/lib/campaigns/queue', () => ({ planCampaignBatch: vi.fn(async () => ({ size: 40, spacingMs: 0 })), parseScheduledAt: vi.fn(() => null), processCampaign: vi.fn() }));
vi.mock('@/lib/email/delivery', () => ({ getEmailSettings: vi.fn(async () => ({ companyAddress: '1 Main St' })) }));
const sendingStopped = vi.fn();
vi.mock('@/lib/deliverability/sending-stop', async (original) => ({
  ...(await original<typeof import('@/lib/deliverability/sending-stop')>()),
  sendingStopped: () => sendingStopped(),
}));

import { db } from '@/lib/db';
import { POST } from './route';

beforeEach(() => vi.clearAllMocks());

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
});
