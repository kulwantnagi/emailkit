import { describe, expect, it, vi, beforeEach } from 'vitest';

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
      upsert: vi.fn(),
    },
    account: {
      upsert: vi.fn(),
    },
    teamInvitation: {
      update: vi.fn(),
    },
  },
}));

vi.mock('@/lib/team', () => ({
  getInvitationByToken: vi.fn(),
}));

vi.mock('@/lib/auth/password', () => ({
  hashPassword: vi.fn().mockResolvedValue('mock-hash'),
}));

vi.mock('@/lib/auth/server-session', () => ({
  issueSession: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/audit/audit-logger', () => ({
  logAuditEvent: vi.fn(),
}));

import { acceptInviteAction } from './actions';
import { getInvitationByToken } from '@/lib/team';
import { db } from '@/lib/db';
import { logAuditEvent } from '@/lib/audit/audit-logger';

describe('acceptInviteAction (Password Enforcement & Audit Logging)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects passwords shorter than 10 characters', async () => {
    (getInvitationByToken as any).mockResolvedValue({
      valid: true,
      invitation: { id: 'inv-1', email: 'invitee@example.com', role: 'MEMBER' },
    });

    const formData = new FormData();
    formData.append('token', 'valid-token');
    formData.append('password', 'Short1!');
    formData.append('confirmPassword', 'Short1!');

    const res = await acceptInviteAction(null, formData);
    expect(res).toEqual({ error: 'Use at least 10 characters.' });
    expect(db.user.upsert).not.toHaveBeenCalled();
  });

  it('rejects passwords lacking complexity (e.g. no numbers or special chars)', async () => {
    (getInvitationByToken as any).mockResolvedValue({
      valid: true,
      invitation: { id: 'inv-1', email: 'invitee@example.com', role: 'MEMBER' },
    });

    const formData = new FormData();
    formData.append('token', 'valid-token');
    formData.append('password', 'LongPasswordWithoutSpecialOrNumbers');
    formData.append('confirmPassword', 'LongPasswordWithoutSpecialOrNumbers');

    const res = await acceptInviteAction(null, formData);
    expect(res.error).toMatch(/number|special character/i);
    expect(db.user.upsert).not.toHaveBeenCalled();
  });

  it('accepts strong password and records audit event upon activation', async () => {
    (getInvitationByToken as any).mockResolvedValue({
      valid: true,
      invitation: { id: 'inv-1', email: 'invitee@example.com', role: 'MEMBER' },
    });

    const mockUser = {
      id: 'u-invitee',
      email: 'invitee@example.com',
      role: 'MEMBER',
    };
    (db.user.upsert as any).mockResolvedValue(mockUser);
    (db.account.upsert as any).mockResolvedValue({});
    (db.teamInvitation.update as any).mockResolvedValue({});

    const formData = new FormData();
    formData.append('token', 'valid-token');
    formData.append('password', 'StrongP@ssw0rd2026');
    formData.append('confirmPassword', 'StrongP@ssw0rd2026');

    await expect(acceptInviteAction(null, formData)).rejects.toThrow('NEXT_REDIRECT');

    expect(db.teamInvitation.update).toHaveBeenCalledWith({
      where: { id: 'inv-1' },
      data: expect.objectContaining({ status: 'ACCEPTED' }),
    });

    expect(logAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_INVITE_ACCEPTED',
        actorId: 'u-invitee',
        actorEmail: 'invitee@example.com',
      })
    );
  });
});
