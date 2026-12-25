import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
const session = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@x.co', role: 'admin' } as any }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }));
vi.mock('@/lib/db', () => ({ db: {} }));
const pm = vi.hoisted(() => ({
  exchangeCode: vi.fn(async () => ({ refreshToken: '1//REFRESH' })),
  saveConnection: vi.fn(async () => {}),
  sendingDomain: vi.fn(async () => 'example.com'),
}));
vi.mock('@/lib/deliverability/postmaster', async (orig) => ({ ...(await orig<any>()), ...pm }));

import { GET } from './route';
import { signState } from '@/lib/deliverability/postmaster';

const NOW = Date.now();
const req = (q: Record<string, string>) =>
  new NextRequest(`https://kit.x.co/api/postmaster/callback?${new URLSearchParams(q)}`);
const where = (res: Response) => new URL(res.headers.get('location')!).searchParams.get('postmaster');

beforeEach(() => {
  vi.clearAllMocks();
  process.env.AUTH_SECRET = 'route-test-secret';
  process.env.GOOGLE_CLIENT_ID = 'cid';
  process.env.GOOGLE_CLIENT_SECRET = 'csecret';
  session.user = { id: 'u1', email: 'a@x.co', role: 'admin' };
});

describe('/api/postmaster/callback', () => {
  it('exchanges the code and stores the connection for a valid state', async () => {
    const res = await GET(req({ code: 'c0de', state: signState('u1') }), {} as any);
    expect(where(res)).toBe('connected');
    expect(pm.exchangeCode).toHaveBeenCalledWith('c0de', expect.stringMatching(/\/api\/postmaster\/callback$/), expect.anything());
    expect(pm.saveConnection).toHaveBeenCalledWith('1//REFRESH', 'example.com');
    expect(res.headers.get('location')).not.toContain('REFRESH');
  });

  it('rejects an invalid state without exchanging the code', async () => {
    const res = await GET(req({ code: 'c0de', state: 'forged.state' }), {} as any);
    expect(where(res)).toBe('invalid_state');
    expect(pm.exchangeCode).not.toHaveBeenCalled();
  });

  it('rejects an expired state', async () => {
    const res = await GET(req({ code: 'c0de', state: signState('u1', new Date(NOW - 11 * 60_000)) }), {} as any);
    expect(where(res)).toBe('invalid_state');
    expect(pm.exchangeCode).not.toHaveBeenCalled();
  });

  it("rejects another admin's state", async () => {
    const res = await GET(req({ code: 'c0de', state: signState('someone-else') }), {} as any);
    expect(where(res)).toBe('invalid_state');
    expect(pm.exchangeCode).not.toHaveBeenCalled();
  });

  it.each(['editor', 'viewer'])('refuses a %s before looking at the code', async (role) => {
    session.user = { id: 'u1', email: 'e@x.co', role };
    const res = await GET(req({ code: 'c0de', state: signState('u1') }), {} as any);
    expect(res.status).toBe(403);
    expect(pm.exchangeCode).not.toHaveBeenCalled();
  });

  it('refuses a signed-out visitor', async () => {
    session.user = null;
    expect((await GET(req({ code: 'c0de', state: signState('u1') }), {} as any)).status).toBe(401);
    expect(pm.exchangeCode).not.toHaveBeenCalled();
  });

  it('reports a declined consent', async () => {
    const res = await GET(req({ error: 'access_denied', state: signState('u1') }), {} as any);
    expect(where(res)).toBe('denied');
    expect(pm.exchangeCode).not.toHaveBeenCalled();
  });

  it('reports a failed exchange without storing anything', async () => {
    pm.exchangeCode.mockRejectedValueOnce(new Error('Google sign-in failed (HTTP 400): invalid_grant'));
    const res = await GET(req({ code: 'c0de', state: signState('u1') }), {} as any);
    expect(where(res)).toBe('error');
    expect(pm.saveConnection).not.toHaveBeenCalled();
  });
});
