import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const session = vi.hoisted(() => ({ role: null as string | null }));
vi.mock('@/lib/auth/server-session', () => ({
  getServerSession: async () => (session.role ? { user: { id: 'u', role: session.role } } : null),
}));
vi.mock('@/lib/deliverability/signup-health', () => ({ releaseForm: vi.fn() }));

import { releaseForm } from '@/lib/deliverability/signup-health';
import { POST } from './route';

const release = () =>
  POST(new NextRequest('https://app.test/api/forms/f1/release', { method: 'POST' }), { params: Promise.resolve({ id: 'f1' }) });

describe('POST /api/forms/[id]/release', () => {
  beforeEach(() => vi.mocked(releaseForm).mockClear());

  it('refuses anyone who may not send campaigns', async () => {
    for (const [role, status] of [[null, 401], ['viewer', 403], ['editor', 403]] as const) {
      session.role = role;
      expect((await release()).status).toBe(status);
    }
    expect(releaseForm).not.toHaveBeenCalled();
  });

  it('lets an admin release the form', async () => {
    session.role = 'admin';
    expect((await release()).status).toBe(200);
    expect(releaseForm).toHaveBeenCalledWith('f1');
  });
});
