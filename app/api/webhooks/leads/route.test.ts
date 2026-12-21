import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockCapture } = vi.hoisted(() => ({
  mockCapture: vi.fn(),
}));

vi.mock('@/lib/contacts/intake', () => ({
  contactIntake: {
    capture: mockCapture,
  },
}));

vi.mock('@/lib/http/rate-limit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/http/rate-limit')>();
  return {
    ...actual,
    rateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })),
  };
});

import { GET, POST } from './route';
import { leadsWebhookToken } from '@/lib/email/links';

describe('/api/webhooks/leads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AUTH_SECRET = 'test-auth-secret-at-least-32-characters-long';
    mockCapture.mockResolvedValue({
      contact: {
        id: 'c_123',
        email: 'lead@example.com',
        firstName: 'Alex',
        lastName: 'Rivera',
        status: 'SUBSCRIBED',
      },
      created: true,
      addedTagIds: ['tag_1'],
    });
  });

  it('rejects requests without a valid token', async () => {
    const req = new NextRequest('https://example.com/api/webhooks/leads');
    const res = await GET(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(401);
  });

  it('returns readiness confirmation on GET with valid token', async () => {
    const token = leadsWebhookToken();
    const req = new NextRequest(`https://example.com/api/webhooks/leads?token=${token}`);
    const res = await GET(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.method).toBe('POST');
  });

  it('captures a lead from Zapier/Pabbly JSON payload with tags and custom fields', async () => {
    const token = leadsWebhookToken();
    const req = new NextRequest(`https://example.com/api/webhooks/leads?token=${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'lead@example.com',
        name: 'Alex Rivera',
        phone: '+15550101',
        tags: 'pabbly-lead, webinar',
        source: 'pabbly',
        company: 'Acme Inc',
      }),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.created).toBe(true);
    expect(mockCapture).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'lead@example.com',
        firstName: 'Alex',
        lastName: 'Rivera',
        phone: '+15550101',
        tagNames: ['pabbly-lead', 'webinar'],
        customFields: expect.objectContaining({
          company: 'Acme Inc',
          leadSource: 'pabbly',
        }),
      }),
      { kind: 'WEBHOOK', workflowId: 'leads-inbound' }
    );
  });

  it('supports x-www-form-urlencoded payloads and query tag', async () => {
    const token = leadsWebhookToken();
    const req = new NextRequest(`https://example.com/api/webhooks/leads?token=${token}&tag=zapier`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email_address: 'zap@example.com',
        first_name: 'Sam',
      }).toString(),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(201);
    expect(mockCapture).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'zap@example.com',
        firstName: 'Sam',
        tagNames: ['zapier'],
      }),
      { kind: 'WEBHOOK', workflowId: 'leads-inbound' }
    );
  });

  it('returns 400 when email is missing', async () => {
    const token = leadsWebhookToken();
    const req = new NextRequest(`https://example.com/api/webhooks/leads?token=${token}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ firstName: 'NoEmail' }),
    });

    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
    expect(mockCapture).not.toHaveBeenCalled();
  });
});
