import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', () => ({
  db: {
    emailTemplate: {
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

const mockSession = vi.fn();
vi.mock('@/lib/auth/server-session', () => ({
  getServerSession: () => mockSession(),
}));

import { GET, PUT, DELETE } from './route';
import { db } from '@/lib/db';

describe('Templates [id] Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession.mockResolvedValue({ user: { id: 'u1', email: 'admin@emailkit.online', role: 'admin' } });
  });

  it('GET returns 404 when template does not exist', async () => {
    (db.emailTemplate.findUnique as any).mockResolvedValue(null);

    const req = new NextRequest('http://localhost/api/templates/tmpl-missing');
    const res = await GET(req, { params: Promise.resolve({ id: 'tmpl-missing' }) });
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  it('GET returns template data when found', async () => {
    (db.emailTemplate.findUnique as any).mockResolvedValue({
      id: 'tmpl-1',
      name: 'Welcome Template',
      subject: 'Welcome!',
      htmlContent: '<p>Hi</p>',
      category: 'onboarding',
    });

    const req = new NextRequest('http://localhost/api/templates/tmpl-1');
    const res = await GET(req, { params: Promise.resolve({ id: 'tmpl-1' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.name).toBe('Welcome Template');
  });

  it('PUT updates template fields and returns updated data', async () => {
    (db.emailTemplate.findUnique as any).mockResolvedValue({ id: 'tmpl-1', name: 'Old' });
    (db.emailTemplate.update as any).mockResolvedValue({
      id: 'tmpl-1',
      name: 'New Name',
      subject: 'New Subject',
      htmlContent: '<p>Updated</p>',
      category: 'double-opt-in',
    });

    const req = new NextRequest('http://localhost/api/templates/tmpl-1', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'New Name',
        subject: 'New Subject',
        htmlContent: '<p>Updated</p>',
        category: 'double-opt-in',
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'tmpl-1' }) });
    expect(res.status).toBe(200);
    expect(db.emailTemplate.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'tmpl-1' },
        data: expect.objectContaining({
          name: 'New Name',
          subject: 'New Subject',
          category: 'double-opt-in',
        }),
      })
    );
  });

  it('DELETE deletes template and returns success', async () => {
    (db.emailTemplate.findUnique as any).mockResolvedValue({ id: 'tmpl-1' });
    (db.emailTemplate.delete as any).mockResolvedValue({});

    const req = new NextRequest('http://localhost/api/templates/tmpl-1', { method: 'DELETE' });
    const res = await DELETE(req, { params: Promise.resolve({ id: 'tmpl-1' }) });
    expect(res.status).toBe(200);
    expect(db.emailTemplate.delete).toHaveBeenCalledWith({ where: { id: 'tmpl-1' } });
  });
});
