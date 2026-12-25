import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const updateMany = vi.fn();
const session = vi.fn();
vi.mock('@/lib/db', () => ({ db: { broadcast: { updateMany: (...args: unknown[]) => updateMany(...args) } } }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: () => session() }));

import { POST } from './route';

const call = () =>
  POST(new NextRequest('https://mail.test/api/campaigns/b1/cancel', { method: 'POST' }), {
    params: Promise.resolve({ id: 'b1' }),
  });
const as = (role: string) => ({ user: { id: 'u1', email: 'a@b.co', role } });

describe('POST /api/campaigns/[id]/cancel', () => {
  beforeEach(() => {
    updateMany.mockReset();
    session.mockReset();
  });

  it('needs a signed-in user who may send campaigns', async () => {
    session.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    session.mockResolvedValue(as('editor'));
    expect((await call()).status).toBe(403);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('cancels only campaigns that are scheduled, sending or paused', async () => {
    session.mockResolvedValue(as('admin'));
    updateMany.mockResolvedValue({ count: 1 });
    expect((await call()).status).toBe(200);
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'b1', status: { in: ['SCHEDULED', 'SENDING', 'PAUSED'] } },
      data: { status: 'CANCELLED', lockedUntil: null },
    });
  });

  it('says so when the campaign already finished', async () => {
    session.mockResolvedValue(as('admin'));
    updateMany.mockResolvedValue({ count: 0 });
    expect((await call()).status).toBe(409);
  });
});
