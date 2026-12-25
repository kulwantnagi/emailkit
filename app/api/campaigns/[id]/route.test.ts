import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const RAW = 'smtp; 550 5.1.1 <jane.doe@example.com> rejected by 203.0.113.7 abcdefghijklmnopqrstuvwxyz0123456789';
const db = vi.hoisted(() => ({ broadcast: { findUnique: vi.fn() } }));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/auth/server-session', () => ({
  getServerSession: async () => ({ user: { id: 'u1', email: 'a@b.co', role: 'admin' } }),
}));

import { GET } from './route';

describe('GET /api/campaigns/[id]', () => {
  it('never sends the raw provider text, addresses or IPs to the browser', async () => {
    db.broadcast.findUnique.mockResolvedValue({
      id: 'b1',
      recipients: [{ id: 'r1', email: 'x@y.co', status: 'BOUNCED', error: RAW }],
    });
    const res = await GET(new NextRequest('https://mail.test/api/campaigns/b1'), { params: Promise.resolve({ id: 'b1' }) });
    const body = JSON.stringify(await res.json());
    expect(body).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789');
    expect(body).not.toContain('203.0.113.7');
    expect(body).not.toContain('jane.doe@example.com');
    expect(body).toContain('Bounced: ');
  });
});
