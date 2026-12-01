'use server';

import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { passwordFingerprint, passwordProblem, readPasswordResetToken } from '@/lib/auth/password-reset';
import { logAuditEvent } from '@/lib/audit/audit-logger';

const EXPIRED = 'This reset link has expired or was already used. Request a new one.';

export async function resetPassword(_prev: unknown, formData: FormData) {
  const problem = passwordProblem(formData.get('password'), formData.get('confirm'));
  if (problem) return { done: false, message: problem };

  const token = await readPasswordResetToken(formData.get('token'));
  if (!token) return { done: false, message: EXPIRED };

  const user = await db.user.findUnique({
    where: { id: token.userId },
    select: { id: true, passwordHash: true, banned: true },
  });
  // The fingerprint no longer matches once the password has been changed, so a link works once.
  if (!user || user.banned || passwordFingerprint(user.passwordHash) !== token.fingerprint) {
    return { done: false, message: EXPIRED };
  }

  await db.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(String(formData.get('password'))) },
  });

  logAuditEvent({
    action: 'AUTH_PASSWORD_RESET',
    actorId: user.id,
    actorEmail: user.id,
    details: { reason: 'User completed token-based password reset' },
  });

  return { done: true, message: 'Your password has been changed. You can sign in with it now.' };
}
