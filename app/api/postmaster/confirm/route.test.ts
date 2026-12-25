import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
const session = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@x.co', role: 'admin' } as any }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }));
const updateMany = vi.hoisted(() => vi.fn(async () => ({ count: 1 })));
const findUnique = vi.hoisted(() => vi.fn(async () => null));
vi.mock('@/lib/db', () => ({ db: { postmasterConnection: { updateMany, findUnique } } }));

import { POST } from './route';

const req = () => new NextRequest('https://kit.x.co/api/postmaster/confirm', { method: 'POST' });
beforeEach(() => {
  vi.clearAllMocks();
  session.user = { id: 'u1', email: 'a@x.co', role: 'admin' };
});

describe('/api/postmaster/confirm', () => {
  it('confirms for an admin', async () => {
    expect((await POST(req(), {} as any)).status).toBe(200);
    expect(updateMany.mock.calls[0]).toBeDefined();
    expect((updateMany.mock.calls[0] as any)[0].data.confirmedAt).toBeInstanceOf(Date);
    expect(findUnique).toHaveBeenCalled(); // enforcement runs right after confirming
  });

  it('still confirms when enforcement fails', async () => {
    findUnique.mockRejectedValueOnce(new Error('db down'));
    expect((await POST(req(), {} as any)).status).toBe(200);
  });

  it.each(['editor', 'viewer'])('confirm route requires admin: refuses a %s', async (role) => {
    session.user = { id: 'u2', email: 'e@x.co', role };
    expect((await POST(req(), {} as any)).status).toBe(403);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('refuses a signed-out visitor', async () => {
    session.user = null;
    expect((await POST(req(), {} as any)).status).toBe(401);
  });

  it('says when nothing has been read yet', async () => {
    updateMany.mockResolvedValueOnce({ count: 0 });
    expect((await POST(req(), {} as any)).status).toBe(409);
  });
});
