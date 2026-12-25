import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const RAW = 'smtp; 550 5.1.1 <other.person@victim.org> rejected by 203.0.113.7 abcdefghijklmnopqrstuvwxyz0123456789';
const db = vi.hoisted(() => ({
  contact: { findUnique: vi.fn(), count: vi.fn() },
  formSubmission: { findMany: vi.fn(async () => []) },
  audienceSegment: { findMany: vi.fn(async () => []) },
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/auth/server-session', () => ({
  getServerSession: async () => ({ user: { id: 'u1', email: 'a@b.co', role: 'admin' } }),
}));

import { GET } from './route';

describe('GET /api/contacts/[id]', () => {
  beforeEach(() => {
    db.contact.findUnique.mockResolvedValue({
      id: 'c1',
      email: 'jane.doe@example.com',
      createdAt: new Date(),
      tags: [],
      workflowRuns: [],
      broadcastRecipients: [
        {
          id: 'r1',
          status: 'BOUNCED',
          error: RAW,
          createdAt: new Date(),
          deliveredAt: null,
          openedAt: null,
          broadcast: { id: 'b1', title: 'T', subject: 'S' },
        },
      ],
    });
  });

  it('never sends the raw provider text, addresses or IPs to the browser', async () => {
    const res = await GET(new NextRequest('https://mail.test/api/contacts/c1'), { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(200);
    const body = JSON.stringify(await res.json());
    expect(body).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789');
    expect(body).not.toContain('203.0.113.7');
    expect(body).not.toContain('other.person@victim.org');
    expect(body).toContain('Bounced: ');
  });
});
