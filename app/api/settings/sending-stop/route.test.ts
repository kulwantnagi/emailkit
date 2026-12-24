import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
const session = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@x.co', role: 'admin' } as any }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => ({ user: session.user })) }));
const lift = vi.fn();
vi.mock('@/lib/deliverability/sending-stop', () => ({
  sendingStopped: vi.fn(async () => ({ stopped: true, reason: 'r' })),
  liftSendingStop: (...a: unknown[]) => lift(...a),
}));

import { DELETE, GET } from './route';

const req = (method: string) => new NextRequest('https://kit.x.co/api/settings/sending-stop', { method });
beforeEach(() => vi.clearAllMocks());

describe('/api/settings/sending-stop', () => {
  it.each([
    ['super_admin', true],
    ['admin', true],
    ['editor', false],
    ['viewer', false],
  ])('GET tells a %s whether they can lift: %s', async (role, canLift) => {
    session.user = { id: 'u1', email: 'a@x.co', role };
    const json = await (await GET(req('GET'), {} as any)).json();
    expect(json.data).toEqual({ stopped: true, reason: 'r', canLift });
  });

  it('DELETE lifts for an admin and refuses an editor', async () => {
    session.user = { id: 'u1', email: 'a@x.co', role: 'admin' };
    expect((await DELETE(req('DELETE'), {} as any)).status).toBe(200);
    expect(lift).toHaveBeenCalledWith('u1', 'a@x.co', expect.anything());
    session.user = { id: 'u2', email: 'e@x.co', role: 'editor' };
    expect((await DELETE(req('DELETE'), {} as any)).status).toBe(403);
    expect(lift).toHaveBeenCalledTimes(1);
  });
});
