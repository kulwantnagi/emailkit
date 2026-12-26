import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', () => ({
  db: {
    form: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    formSubmission: {
      create: vi.fn(),
    },
    rateLimit: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({}),
    },
  },
}));

vi.mock('@/lib/contacts/intake', () => ({
  contactIntake: {
    capture: vi.fn().mockResolvedValue({ contact: { id: 'c1', email: 'test@example.com' }, created: true, addedTagIds: [] }),
  },
  normalizeEmail: (e: any) => {
    const s = String(e || '').trim().toLowerCase();
    return s.includes('@') ? s : null;
  },
}));

vi.mock('@/lib/contacts/opt-in', () => ({
  startDoubleOptIn: vi.fn().mockResolvedValue('pending'),
}));

import { POST } from './route';
import { db } from '@/lib/db';
import { contactIntake } from '@/lib/contacts/intake';
import { AddressRejectedError } from '@/lib/deliverability/address-check';

describe('Form Submission API (Route Protection & DPDPA Consent)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects oversized payloads (> 64KB) with 413', async () => {
    const req = new NextRequest('http://localhost/api/forms/form-1/submit', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': '70000',
      },
      body: JSON.stringify({ email: 'a@b.com' }),
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'form-1' }) });
    expect(res.status).toBe(413);
    const json = await res.json();
    expect(json.error).toMatch(/Payload too large/);
  });

  it('rejects emails exceeding RFC 5321 length (254 chars)', async () => {
    const longEmail = 'a'.repeat(250) + '@example.com';
    const req = new NextRequest('http://localhost/api/forms/form-1/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: longEmail }),
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'form-1' }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toMatch(/maximum 254 characters/);
  });

  it('traps honeypot submissions silently without creating database records', async () => {
    const req = new NextRequest('http://localhost/api/forms/form-1/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'bot@example.com', website: 'https://spamsite.xyz' }),
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'form-1' }) });
    expect(res.status).toBe(200);
    expect(db.formSubmission.create).not.toHaveBeenCalled();
    expect(contactIntake.capture).not.toHaveBeenCalled();
  });

  it('attaches DPDPA 2023 Sec 6 consent audit metadata on valid submission', async () => {
    (db.form.findUnique as any).mockResolvedValue({
      id: 'form-1',
      title: 'Newsletter Signup',
      status: 'ACTIVE',
      doubleOptIn: false,
      tagId: 'tag-1',
    });
    (db.formSubmission.create as any).mockResolvedValue({ id: 'sub-1' });
    (db.form.update as any).mockResolvedValue({});

    const req = new NextRequest('http://localhost/api/forms/form-1/submit', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': '203.0.113.195',
      },
      body: JSON.stringify({
        email: 'user@emailkit.online',
        firstName: 'Alex',
        lastName: 'Rivera',
      }),
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'form-1' }) });
    expect(res.status).toBe(200);
    expect(contactIntake.capture).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'user@emailkit.online',
        firstName: 'Alex',
        lastName: 'Rivera',
        customFields: expect.objectContaining({
          dpdpaConsent: expect.objectContaining({
            status: 'GRANTED',
            noticeVersion: 'v1.0',
            formId: 'form-1',
            ipAddress: '203.0.113.195',
            method: 'EXPLICIT_FORM_SUBMIT',
          }),
        }),
      }),
      { kind: 'FORM', formId: 'form-1' }
    );
  });

  it('answers 422 with the suggestion when the address is refused', async () => {
    (db.form.findUnique as any).mockResolvedValue({ id: 'form-1', title: 'T', status: 'ACTIVE', doubleOptIn: false });
    (contactIntake.capture as any).mockRejectedValueOnce(new AddressRejectedError('typo', 'jane@gmail.com'));
    const req = new NextRequest('http://localhost/api/forms/form-1/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'jane@gmial.com' }),
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'form-1' }) });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      success: false,
      error: 'That email address looks mistyped. Did you mean jane@gmail.com?',
      suggestion: 'jane@gmail.com',
    });
    expect(db.formSubmission.create).not.toHaveBeenCalled();
  });
});
