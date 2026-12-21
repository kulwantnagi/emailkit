import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    const err = new Error('NEXT_REDIRECT');
    (err as any).digest = `NEXT_REDIRECT;replace;${url};`;
    throw err;
  }),
}));
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('@/lib/db', () => ({
  db: {
    user: { count: vi.fn(), create: vi.fn() },
    account: { create: vi.fn() },
  },
}));
vi.mock('@/lib/auth/password', () => ({ hashPassword: vi.fn().mockResolvedValue('hash') }));
vi.mock('@/lib/auth/server-session', () => ({ issueSession: vi.fn() }));
vi.mock('@/lib/http/rate-limit', () => ({
  clientAddress: () => '1.1.1.1',
  LIMITS: { signInIp: {}, ownerSetup: {} },
  rateLimit: vi.fn(async () => ({ allowed: true })),
}));
vi.mock('@/lib/audit/audit-logger', () => ({ logAuditEvent: vi.fn() }));

import { db } from '@/lib/db';
import { setupOwnerAction } from './actions';

const KEY = 'server-cron-secret-0123456789abcdef';

function form(fields: Record<string, string>) {
  const f = new FormData();
  const all = {
    email: 'Owner@Example.com',
    name: 'Owner',
    setupKey: KEY,
    password: 'Str0ng!Password',
    confirmPassword: 'Str0ng!Password',
    ...fields,
  };
  for (const [k, v] of Object.entries(all)) f.set(k, v);
  return f;
}

describe('setupOwnerAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = KEY;
    process.env.NEXT_PUBLIC_PRIMARY_OWNER_EMAIL = 'owner@example.com';
    vi.mocked(db.user.count).mockResolvedValue(0);
    vi.mocked(db.user.create).mockResolvedValue({ id: 'u1', email: 'owner@example.com' } as any);
  });

  it('creates the Super Admin on a fresh install and signs them in', async () => {
    await expect(setupOwnerAction(null, form({}))).rejects.toThrow('NEXT_REDIRECT');
    expect(db.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ email: 'owner@example.com', role: 'super_admin', passwordHash: 'hash' }),
    });
    expect(db.account.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'u1', provider: 'credentials', password: 'hash' }),
    });
  });

  it('is closed once any user exists', async () => {
    vi.mocked(db.user.count).mockResolvedValue(1);
    expect(await setupOwnerAction(null, form({}))).toEqual({ error: expect.stringContaining('already complete') });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it('needs the setup key', async () => {
    expect(await setupOwnerAction(null, form({ setupKey: 'wrong' }))).toEqual({ error: 'The setup key is not correct.' });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it('only accepts the owner email', async () => {
    expect(await setupOwnerAction(null, form({ email: 'someone@else.com' }))).toEqual({
      error: expect.stringContaining('not the owner email'),
    });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it('is unavailable when the server has no CRON_SECRET', async () => {
    process.env.CRON_SECRET = '';
    expect(await setupOwnerAction(null, form({ setupKey: '' }))).toEqual({ error: expect.stringContaining('CRON_SECRET') });
  });

  it('refuses a placeholder or short CRON_SECRET as the key', async () => {
    process.env.CRON_SECRET = 'replace-with-a-long-random-cron-secret';
    expect(await setupOwnerAction(null, form({ setupKey: 'replace-with-a-long-random-cron-secret' }))).toEqual({
      error: expect.stringContaining('placeholder'),
    });
    process.env.CRON_SECRET = 'short-key';
    expect(await setupOwnerAction(null, form({ setupKey: 'short-key' }))).toEqual({ error: expect.stringContaining('placeholder') });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it('stops after the overall setup limit, whatever the IP', async () => {
    const { rateLimit } = await import('@/lib/http/rate-limit');
    vi.mocked(rateLimit).mockResolvedValueOnce({ allowed: true } as any).mockResolvedValueOnce({ allowed: false } as any);
    expect(await setupOwnerAction(null, form({}))).toEqual({ error: expect.stringContaining('Too many setup attempts') });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it('applies the password rules', async () => {
    expect(await setupOwnerAction(null, form({ password: 'short', confirmPassword: 'short' }))).toEqual({
      error: expect.stringContaining('at least 10'),
    });
    expect(db.user.create).not.toHaveBeenCalled();
  });
});
