import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
const session = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@x.co', role: 'admin' } as any }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }));
vi.mock('@/lib/db', () => ({ db: {} }));

import { GET } from './route';
import { verifyState } from '@/lib/deliverability/postmaster';

const req = () => new NextRequest('https://evil.example/api/postmaster/connect', { headers: { host: 'evil.example' } });

beforeEach(() => {
  process.env.AUTH_SECRET = 'route-test-secret';
  process.env.GOOGLE_CLIENT_ID = 'cid';
  process.env.GOOGLE_CLIENT_SECRET = 'csecret';
  session.user = { id: 'u1', email: 'a@x.co', role: 'admin' };
});

describe('/api/postmaster/connect', () => {
  it('redirects an admin to Google with a signed state and the APP_URL redirect URI', async () => {
    const res = await GET(req(), {} as any);
    expect(res.status).toBe(307);
    const url = new URL(res.headers.get('location')!);
    expect(url.hostname).toBe('accounts.google.com');
    expect(url.searchParams.get('access_type')).toBe('offline');
    const redirect = url.searchParams.get('redirect_uri')!;
    expect(redirect).toMatch(/\/api\/postmaster\/callback$/);
    expect(redirect).not.toContain('evil.example');
    expect(verifyState(url.searchParams.get('state'), 'u1')).toBe(true);
  });

  it.each(['editor', 'viewer'])('refuses a %s', async (role) => {
    session.user = { id: 'u2', email: 'e@x.co', role };
    expect((await GET(req(), {} as any)).status).toBe(403);
  });

  it('refuses a signed-out visitor', async () => {
    session.user = null;
    expect((await GET(req(), {} as any)).status).toBe(401);
  });

  it('sends the admin back to settings when the Google client is not configured', async () => {
    delete process.env.GOOGLE_CLIENT_ID;
    const res = await GET(req(), {} as any);
    expect(res.headers.get('location')).toMatch(/\/settings\/delivery\?postmaster=not_configured$/);
  });
});
