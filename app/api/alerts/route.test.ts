import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
const session = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@x.co', role: 'admin' } as any }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => ({ user: session.user })) }));
const dbm = vi.hoisted(() => ({
  findMany: vi.fn(),
  updateMany: vi.fn(),
}));
vi.mock('@/lib/db', () => ({ db: { deliverabilityAlert: dbm } }));

import { GET, POST } from './route';

const get = () => new NextRequest('https://kit.x.co/api/alerts');
const post = (body: unknown) =>
  new NextRequest('https://kit.x.co/api/alerts', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  vi.clearAllMocks();
  session.user = { id: 'u1', email: 'a@x.co', role: 'admin' };
  dbm.findMany.mockResolvedValue([{ id: 'a1', kind: 'sending_stopped', key: 'sending_stopped', message: 'm', createdAt: new Date('2026-12-25T09:00:00Z') }]);
  dbm.updateMany.mockResolvedValue({ count: 1 });
});

describe('/api/alerts', () => {
  it('GET lists open alerts', async () => {
    session.user = { id: 'u2', email: 'v@x.co', role: 'viewer' };
    const json = await (await GET(get(), {} as any)).json();
    expect(dbm.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { resolvedAt: null }, orderBy: { createdAt: 'desc' }, take: 20 }));
    expect(json.data.alerts).toHaveLength(1);
    expect(json.data.alerts[0]).toMatchObject({ id: 'a1', kind: 'sending_stopped', message: 'm' });
    expect(json.data.canDismiss).toBe(false);
    session.user = { id: 'u1', email: 'a@x.co', role: 'super_admin' };
    expect((await (await GET(get(), {} as any)).json()).data.canDismiss).toBe(true);
  });

  it('POST dismiss needs admin', async () => {
    expect((await POST(post({ id: 'a1' }), {} as any)).status).toBe(200);
    expect(dbm.updateMany).toHaveBeenCalledWith({ where: { id: 'a1', resolvedAt: null }, data: { resolvedAt: expect.any(Date) } });
    session.user = { id: 'u2', email: 'e@x.co', role: 'editor' };
    expect((await POST(post({ id: 'a1' }), {} as any)).status).toBe(403);
    expect(dbm.updateMany).toHaveBeenCalledTimes(1);
  });

  it('POST rejects a missing id', async () => {
    expect((await POST(post({}), {} as any)).status).toBe(400);
  });
});
