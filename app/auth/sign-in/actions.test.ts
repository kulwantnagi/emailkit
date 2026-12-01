import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('next/headers', () => ({
  headers: vi.fn().mockResolvedValue(
    new Headers({
      'cf-connecting-ip': '198.51.100.24',
    })
  ),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    const err = new Error('NEXT_REDIRECT');
    (err as any).digest = `NEXT_REDIRECT;replace;${url};`;
    throw err;
  }),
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

vi.mock('@/lib/auth/password', () => ({
  verifyPassword: vi.fn(),
}));

vi.mock('@/lib/auth/server-session', () => ({
  issueSession: vi.fn().mockResolvedValue(undefined),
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

import { signInWithEmail } from './actions';
import { db } from '@/lib/db';
import { verifyPassword } from '@/lib/auth/password';
import { rateLimit } from '@/lib/http/rate-limit';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { issueSession } from '@/lib/auth/server-session';

describe('signInWithEmail (Brute-Force Defense & Audit Logging)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects missing credentials without hitting the rate limiter or database', async () => {
    const res = await signInWithEmail({ email: '', password: '' });
    expect(res).toEqual({ error: 'Please enter both your email and password.' });
    expect(rateLimit).not.toHaveBeenCalled();
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  it('blocks request and logs audit event when account rate limit is triggered', async () => {
    (rateLimit as any)
      .mockResolvedValueOnce({ allowed: true }) // IP check passes
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 300 }); // Account check fails

    const res = await signInWithEmail({ email: 'target@example.com', password: 'SomePassword123!' });
    expect(res).toEqual({
      error: 'Too many sign-in attempts for this account. Please wait a few minutes and try again.',
    });
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_RATE_LIMITED',
        actorEmail: 'target@example.com',
        ip: '198.51.100.24',
      })
    );
  });

  it('logs failure audit event on invalid password', async () => {
    (rateLimit as any).mockResolvedValue({ allowed: true });
    (db.user.findUnique as any).mockResolvedValue({
      id: 'u-1',
      email: 'user@example.com',
      passwordHash: 'valid-hash',
      banned: false,
    });
    (verifyPassword as any).mockResolvedValue(false);

    const res = await signInWithEmail({ email: 'user@example.com', password: 'WrongPassword123!' });
    expect(res).toEqual({ error: 'Invalid email or password. Please try again.' });
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_LOGIN_FAILURE',
        actorId: 'u-1',
        actorEmail: 'user@example.com',
        details: { reason: 'Invalid password' },
      })
    );
  });

  it('issues session and logs success audit event on valid credentials', async () => {
    (rateLimit as any).mockResolvedValue({ allowed: true });
    const user = {
      id: 'u-1',
      email: 'user@example.com',
      passwordHash: 'valid-hash',
      banned: false,
    };
    (db.user.findUnique as any).mockResolvedValue(user);
    (verifyPassword as any).mockResolvedValue(true);

    await expect(signInWithEmail({ email: 'user@example.com', password: 'CorrectPassword123!' })).rejects.toThrow(
      'NEXT_REDIRECT'
    );

    expect(issueSession).toHaveBeenCalledWith(user);
    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_LOGIN_SUCCESS',
        actorId: 'u-1',
        actorEmail: 'user@example.com',
        ip: '198.51.100.24',
      })
    );
  });
});
