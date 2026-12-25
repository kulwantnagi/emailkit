import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const updateMany = vi.fn();
const session = vi.fn();
const resolveAlert = vi.fn();
vi.mock('@/lib/db', () => ({
  db: { broadcast: { updateMany: (...args: unknown[]) => updateMany(...args), findUnique: async () => ({ status: 'PAUSED', pausedReason: 'Bounce rate of 3%', pausedForPostmasterDate: null }) } },
}));
vi.mock('@/lib/deliverability/campaign-guard', () => ({ isPostmasterPause: () => false, resolvePostmasterAlertsIfClear: vi.fn() }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: () => session() }));
vi.mock('@/lib/deliverability/alerts', () => ({ resolveAlert: (...args: unknown[]) => resolveAlert(...args) }));

import { POST } from './route';

const call = () =>
  POST(new NextRequest('https://mail.test/api/campaigns/b1/resume', { method: 'POST' }), {
    params: Promise.resolve({ id: 'b1' }),
  });
const as = (role: string) => ({ user: { id: 'u1', email: 'a@b.co', role } });

describe('POST /api/campaigns/[id]/resume', () => {
  beforeEach(() => {
    updateMany.mockReset();
    session.mockReset();
    resolveAlert.mockReset();
  });

  it('needs a signed-in user who may send campaigns', async () => {
    session.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    session.mockResolvedValue(as('editor'));
    expect((await call()).status).toBe(403);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('resumes a paused campaign and counts only new emails towards the next pause', async () => {
    session.mockResolvedValue(as('admin'));
    updateMany.mockResolvedValue({ count: 1 });
    const res = await call();
    expect(res.status).toBe(200);
    const arg = updateMany.mock.calls[0][0];
    expect(arg.where).toEqual({ id: 'b1', status: 'PAUSED' });
    expect(arg.data).toMatchObject({ status: 'SENDING', pausedReason: null });
    expect(arg.data).not.toHaveProperty('lockedUntil');
    expect(arg.data.pauseOverrideAt).toBeInstanceOf(Date);
    expect(resolveAlert).toHaveBeenCalledWith('campaign_paused:b1');
  });

  it('is a 409 for a campaign that is not paused', async () => {
    session.mockResolvedValue(as('admin'));
    updateMany.mockResolvedValue({ count: 0 });
    expect((await call()).status).toBe(409);
    expect(resolveAlert).not.toHaveBeenCalled();
  });
});
