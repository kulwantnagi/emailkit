import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
const getServerSession = vi.fn();
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: () => getServerSession() }));
vi.mock('@/lib/email/delivery', () => ({ getEmailSettings: vi.fn(async () => ({ fromEmail: 'me@x.co' })) }));
const checkDraft = vi.fn();
vi.mock('@/lib/deliverability/presend-context', () => ({ checkDraft: (...args: unknown[]) => checkDraft(...args) }));

import { POST } from './route';

const post = (body: unknown) =>
  POST(new NextRequest('https://kit.x.co/api/campaigns/checks', { method: 'POST', body: JSON.stringify(body) }), {} as any);

beforeEach(() => vi.clearAllMocks());

describe('POST /api/campaigns/checks', () => {
  it('returns the checks for a draft', async () => {
    getServerSession.mockResolvedValue({ user: { id: 'u1', role: 'admin' } });
    checkDraft.mockResolvedValue([{ id: 'size', severity: 'block', message: 'Too large' }]);
    const res = await post({ subject: 's', previewText: 'p', html: '<p>x</p>', fromEmail: 'a@b.co' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, checks: [{ id: 'size', severity: 'block', message: 'Too large' }] });
    expect(checkDraft).toHaveBeenCalledWith({ subject: 's', previewText: 'p', html: '<p>x</p>', fromEmail: 'a@b.co' }, { fromEmail: 'me@x.co' });
  });

  it('needs a signed-in user', async () => {
    getServerSession.mockResolvedValue(null);
    expect((await post({})).status).toBe(401);
    expect(checkDraft).not.toHaveBeenCalled();
  });
});
