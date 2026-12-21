'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { db } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { issueSession } from '@/lib/auth/server-session';
import { validatePasswordStrength } from '@/lib/auth/password-rules';
import { checkOwnerSetup } from '@/lib/auth/owner-setup';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';
import { logAuditEvent } from '@/lib/audit/audit-logger';

export async function setupOwnerAction(_prevState: { error?: string } | null, formData: FormData) {
  const email = ((formData.get('email') as string) || '').trim().toLowerCase();
  const name = ((formData.get('name') as string) || '').trim();
  const key = (formData.get('setupKey') as string) || '';
  const password = formData.get('password') as string;
  const confirmPassword = formData.get('confirmPassword') as string;

  try {
    // The setup key is a secret, so guessing it is rate limited like a password.
    const ip = clientAddress(await headers());
    const limit = await rateLimit(LIMITS.signInIp, ip);
    if (!limit.allowed) {
      return { error: 'Too many attempts from this network. Please wait a few minutes and try again.' };
    }
    const overall = await rateLimit(LIMITS.ownerSetup, 'all');
    if (!overall.allowed) {
      return { error: 'Too many setup attempts. Please wait an hour and try again.' };
    }

    const check = checkOwnerSetup({ userCount: await db.user.count(), email, key });
    if (!check.ok) return { error: check.error };

    const validation = validatePasswordStrength(password, confirmPassword);
    if (!validation.valid) return { error: validation.problem || 'Password does not meet the requirements.' };

    const passwordHash = await hashPassword(password);
    const user = await db.user.create({
      data: {
        email,
        name: name || email.split('@')[0],
        passwordHash,
        role: 'super_admin',
        emailVerified: new Date(),
      },
    });
    await db.account.create({
      data: {
        userId: user.id,
        type: 'credentials',
        provider: 'credentials',
        providerAccountId: user.id,
        password: passwordHash,
      },
    });

    logAuditEvent({ action: 'AUTH_OWNER_SETUP', actorId: user.id, actorEmail: user.email, ip });
    await issueSession(user);
  } catch (err: any) {
    if (err?.digest?.startsWith('NEXT_REDIRECT')) throw err;
    console.error('Owner setup error:', err);
    return { error: 'Could not create the owner account. Please try again.' };
  }

  redirect('/');
}
