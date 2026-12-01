'use server';

import { headers } from 'next/headers';
import { db } from '@/lib/db';
import { sendEmail } from '@/lib/email/delivery';
import { createPasswordResetToken } from '@/lib/auth/password-reset';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { APP_NAME, APP_URL } from '@/lib/config/app';

const SAME_ANSWER = {
  done: true,
  message: 'If an account exists for that address, we have emailed a link to reset the password. It works for one hour.',
};

/**
 * Emails a reset link. The answer is the same whether or not the address has an
 * account, so this can't be used to find out who works here.
 */
export async function requestPasswordReset(_prev: unknown, formData: FormData) {
  const email = String(formData.get('email') || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { done: false, message: 'Enter the email address you sign in with.' };
  }

  const ip = clientAddress(await headers());

  const ipLimit = await rateLimit(LIMITS.passwordReset, ip);
  if (!ipLimit.allowed) {
    logAuditEvent({
      action: 'AUTH_RATE_LIMITED',
      actorId: 'anonymous',
      actorEmail: email,
      ip,
      details: { reason: 'Password reset IP rate limit exceeded' },
    });
    return { done: false, message: 'Too many attempts. Please wait a few minutes and try again.' };
  }

  const accountLimit = await rateLimit(LIMITS.passwordResetAccount, email);
  if (!accountLimit.allowed) {
    logAuditEvent({
      action: 'AUTH_RATE_LIMITED',
      actorId: 'anonymous',
      actorEmail: email,
      ip,
      details: { reason: 'Password reset account rate limit exceeded' },
    });
    return { done: false, message: 'Too many attempts for this account. Please wait a few minutes and try again.' };
  }

  try {
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, banned: true },
    });
    if (user && !user.banned) {
      logAuditEvent({
        action: 'AUTH_PASSWORD_RESET_REQUESTED',
        actorId: user.id,
        actorEmail: email,
        ip,
      });

      const link = `${APP_URL}/auth/reset-password?token=${encodeURIComponent(await createPasswordResetToken(user))}`;
      await sendEmail({
        to: email,
        subject: `Reset your ${APP_NAME} password`,
        html: `<div style="max-width: 560px; margin: 0 auto; padding: 32px 24px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #334155;">
  <h1 style="font-size: 20px; color: #111111; margin: 0 0 16px;">Reset your password</h1>
  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 24px;">Someone asked to reset the password for this account. The link works for one hour and can be used once.</p>
  <p style="margin: 0 0 24px;"><a href="${link}" style="display: inline-block; background: #8BE600; color: #0B0B0B; font-weight: 700; font-size: 15px; text-decoration: none; padding: 12px 28px; border-radius: 10px;">Choose a new password</a></p>
  <p style="font-size: 13px; line-height: 1.6; color: #64748b; margin: 0;">If this wasn't you, ignore this email. Your password stays as it is.</p>
</div>`,
        text: `Reset your password (link works for one hour): ${link}`,
      });
    }
  } catch (error) {
    console.error('Password reset request failed:', error);
  }

  return SAME_ANSWER;
}
