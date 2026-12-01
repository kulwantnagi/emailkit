import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('next/headers', () => ({
  headers: vi.fn().mockResolvedValue(
    new Headers({
      'cf-connecting-ip': '198.51.100.99',
    })
  ),
}));

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: vi.fn(),
    },
    rateLimit: {
      updateMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock('@/lib/email/delivery', () => ({
  sendEmail: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock('@/lib/auth/password-reset', () => ({
  createPasswordResetToken: vi.fn().mockResolvedValue('mock-reset-token'),
}));

vi.mock('@/lib/http/rate-limit', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    rateLimit: vi.fn(),
  };
});

vi.mock('@/lib/audit/audit-logger', () => ({
  logAuditEvent: vi.fn(),
}));

import { requestPasswordReset } from './actions';
import { db } from '@/lib/db';
import { rateLimit } from '@/lib/http/rate-limit';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { sendEmail } from '@/lib/email/delivery';

describe('requestPasswordReset (Rate Limiting & Audit Logging)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects invalid email addresses immediately', async () => {
    const formData = new FormData();
    formData.append('email', 'not-an-email');
    const res = await requestPasswordReset(null, formData);
    expect(res).toEqual({ done: false, message: 'Enter the email address you sign in with.' });
    expect(rateLimit).not.toHaveBeenCalled();
  });

  it('blocks and logs audit event when account-level reset rate limit is exceeded', async () => {
    (rateLimit as any)
      .mockResolvedValueOnce({ allowed: true }) // IP check passes
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 600 }); // Account check fails

    const formData = new FormData();
    formData.append('email', 'admin@example.com');

    const res = await requestPasswordReset(null, formData);
    expect(res.done).toBe(false);
    expect(res.message).toMatch(/Too many attempts for this account/);
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_RATE_LIMITED',
        actorEmail: 'admin@example.com',
        ip: '198.51.100.99',
      })
    );
  });

  it('sends reset email and logs audit event when account exists', async () => {
    (rateLimit as any).mockResolvedValue({ allowed: true });
    (db.user.findUnique as any).mockResolvedValue({
      id: 'u-admin',
      passwordHash: 'hash',
      banned: false,
    });

    const formData = new FormData();
    formData.append('email', 'admin@example.com');

    const res = await requestPasswordReset(null, formData);
    expect(res.done).toBe(true);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'admin@example.com',
      })
    );
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_PASSWORD_RESET_REQUESTED',
        actorId: 'u-admin',
        actorEmail: 'admin@example.com',
        ip: '198.51.100.99',
      })
    );
  });
});
