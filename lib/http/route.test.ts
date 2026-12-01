import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createRoute, HttpError, type RouteUser } from '@/lib/http/route';
import type { RoleType } from '@/lib/auth/roles';

vi.mock('@/lib/auth/server-session', () => ({ getServerSession: async () => null }));

function user(role: RoleType): RouteUser {
  return { id: 'u1', email: 'u@example.com', role, isSuperAdmin: role === 'super_admin', isAdmin: false };
}

function setup(signedIn: RouteUser | null, secret: string | null = 's3cret') {
  return createRoute({ getUser: async () => signedIn, machineSecret: () => secret ?? undefined });
}

const ctx = { params: Promise.resolve({}) };
const req = (headers: Record<string, string> = {}) =>
  new NextRequest('http://localhost/api/x', { headers });
const ok = () => Response.json({ success: true });

async function call(fn: (r: NextRequest, c: typeof ctx) => Promise<Response>, r = req()) {
  const res = await fn(r, ctx);
  return { status: res.status, body: await res.json() };
}

describe('route handler module', () => {
  it('rejects a caller with no session', async () => {
    expect((await call(setup(null)('read', ok))).status).toBe(401);
  });

  it('rejects a role below the capability', async () => {
    const route = setup(user('editor'));
    expect((await call(route('content:write', ok))).status).toBe(200);
    expect((await call(route('campaigns:send', ok))).status).toBe(403);
  });

  it('passes the signed-in user to the handler', async () => {
    const admin = user('admin');
    let seen: RouteUser | null = null;
    await setup(admin)('read', (_r, _c, u) => ((seen = u), ok()))(req(), ctx);
    expect(seen).toBe(admin);
  });

  it('lets anyone through a public route', async () => {
    expect((await call(setup(null).public(ok))).status).toBe(200);
  });

  it('requires the bearer secret on a machine route', async () => {
    const route = setup(user('super_admin'));
    expect((await call(route.machine(ok))).status).toBe(401);
    expect((await call(route.machine(ok), req({ authorization: 'Bearer s3cret' }))).status).toBe(200);
    expect((await call(setup(null, null).machine(ok))).status).toBe(503);
  });

  it('accepts either a user or the machine secret with orMachine', async () => {
    const route = setup(null);
    const fn = route('content:write', ok, { orMachine: true });
    expect((await call(fn)).status).toBe(401);
    expect((await call(fn, req({ authorization: 'Bearer s3cret' }))).status).toBe(200);
  });

  it('shows HttpError messages and hides everything else', async () => {
    const route = setup(user('admin'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await call(route('read', () => { throw new HttpError(400, 'Name is required'); }))).toEqual({
      status: 400,
      body: { success: false, error: 'Name is required' },
    });
    expect(await call(route('read', () => { throw new Error('UNIQUE constraint failed: Contact.email'); }))).toEqual({
      status: 500,
      body: { success: false, error: 'Something went wrong' },
    });
    expect((await call(route('read', () => { throw new SyntaxError('bad json'); }))).status).toBe(400);
    spy.mockRestore();
  });
});
