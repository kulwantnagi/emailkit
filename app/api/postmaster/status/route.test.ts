import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
const session = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@x.co', role: 'admin' } as any }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => ({ user: session.user })) }));
const findUnique = vi.hoisted(() => vi.fn());
vi.mock('@/lib/db', () => ({ db: { postmasterConnection: { findUnique } } }));

import { GET } from './route';

beforeEach(() => {
  process.env.GOOGLE_CLIENT_ID = 'cid';
  process.env.GOOGLE_CLIENT_SECRET = 'csecret';
});

describe('/api/postmaster/status', () => {
  it('never selects or returns the refresh token', async () => {
    findUnique.mockResolvedValue({ domain: 'example.com', lastSpamRate: 0.001, lastReadAt: null, lastError: null, connectedAt: new Date() });
    const res = await GET(new NextRequest('https://kit.x.co/api/postmaster/status'), {} as any);
    const json = await res.json();
    expect(json.data).toMatchObject({ configured: true, connected: true, domain: 'example.com', canConnect: true });
    expect(findUnique.mock.calls[0][0].select.refreshToken).toBeUndefined();
    expect(JSON.stringify(json)).not.toMatch(/refreshToken/);
  });

  it('says when the Google client is not configured', async () => {
    delete process.env.GOOGLE_CLIENT_SECRET;
    findUnique.mockResolvedValue(null);
    session.user = { id: 'u2', email: 'v@x.co', role: 'viewer' };
    const json = await (await GET(new NextRequest('https://kit.x.co/api/postmaster/status'), {} as any)).json();
    expect(json.data).toMatchObject({ configured: false, connected: false, canConnect: false });
  });
});
