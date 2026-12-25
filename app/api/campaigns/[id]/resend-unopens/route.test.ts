import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', role: 'admin' } })) }));
vi.mock('@/lib/db', () => ({ db: { broadcast: { create: vi.fn(), findUnique: vi.fn() }, contact: { count: vi.fn() } } }));
vi.mock('@/lib/campaigns/queue', () => ({ planCampaignBatch: vi.fn(), processCampaign: vi.fn(), unopenedWhere: vi.fn() }));
vi.mock('@/lib/email/delivery', () => ({ getEmailSettings: vi.fn(async () => ({ companyAddress: '1 Main St' })) }));
vi.mock('@/lib/deliverability/sending-stop', async (original) => ({
  ...(await original<typeof import('@/lib/deliverability/sending-stop')>()),
  sendingStopped: vi.fn(async () => ({ stopped: false })),
}));
const checkDraft = vi.fn();
vi.mock('@/lib/deliverability/presend-context', () => ({ checkDraft: (...args: unknown[]) => checkDraft(...args) }));

import { db } from '@/lib/db';
import { POST } from './route';

beforeEach(() => vi.clearAllMocks());

describe('POST /api/campaigns/[id]/resend-unopens', () => {
  it('refuses a resend with a blocking check', async () => {
    (db as any).broadcast.findUnique.mockResolvedValue({
      id: 'b1', subject: 'Old', previewText: null, htmlContent: '<p>x</p>', senderEmail: 'a@b.co',
    });
    (db as any).contact.count.mockResolvedValue(2);
    const checks = [{ id: 'dmarc_missing', severity: 'block', message: 'm' }];
    checkDraft.mockResolvedValue(checks);
    const res = await POST(
      new NextRequest('https://kit.x.co/x', { method: 'POST', body: '{}' }),
      { params: Promise.resolve({ id: 'b1' }) }
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ success: false, error: 'Fix the blocking checks before sending', checks });
    expect(checkDraft.mock.calls[0][0]).toEqual({
      subject: 'Did you miss this? Old', previewText: null, html: '<p>x</p>', fromEmail: 'a@b.co',
    });
    expect((db as any).broadcast.create).not.toHaveBeenCalled();
  });
});
