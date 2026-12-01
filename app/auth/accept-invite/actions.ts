'use server';

import { db } from '@/lib/db';
import { getInvitationByToken } from '@/lib/team';
import { hashPassword } from '@/lib/auth/password';
import { issueSession } from '@/lib/auth/server-session';
import { validatePasswordStrength } from '@/lib/auth/password-rules';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { redirect } from 'next/navigation';

export async function acceptInviteAction(
  _prevState: { error?: string; success?: boolean } | null,
  formData: FormData
) {
  const token = (formData.get('token') as string)?.trim();
  const name = (formData.get('name') as string)?.trim();
  const password = formData.get('password') as string;
  const confirmPassword = formData.get('confirmPassword') as string;

  if (!token) {
    return { error: 'Invitation token is missing or invalid.' };
  }

  const verification = await getInvitationByToken(token);
  if (!verification.valid || !verification.invitation) {
    return { error: verification.error || 'Invitation is invalid or has expired.' };
  }

  const invitation = verification.invitation;

  const validation = validatePasswordStrength(password, confirmPassword);
  if (!validation.valid) {
    return { error: validation.problem || 'Password does not meet security requirements.' };
  }

  try {
    const passwordHash = await hashPassword(password);
    const userName = name || invitation.name || invitation.email.split('@')[0];

    // Upsert user in D1
    const user = await db.user.upsert({
      where: { email: invitation.email.toLowerCase() },
      create: {
        email: invitation.email.toLowerCase(),
        name: userName,
        passwordHash,
        role: invitation.role,
        emailVerified: new Date(),
      },
      update: {
        name: userName,
        passwordHash,
        role: invitation.role,
        emailVerified: new Date(),
      },
    });

    // Upsert account
    await db.account.upsert({
      where: {
        provider_providerAccountId: {
          provider: 'credentials',
          providerAccountId: user.id,
        },
      },
      create: {
        userId: user.id,
        type: 'credentials',
        provider: 'credentials',
        providerAccountId: user.id,
        password: passwordHash,
      },
      update: {
        password: passwordHash,
      },
    });

    // Mark invitation as ACCEPTED
    await db.teamInvitation.update({
      where: { id: invitation.id },
      data: {
        status: 'ACCEPTED',
        acceptedAt: new Date(),
      },
    });

    logAuditEvent({
      action: 'AUTH_INVITE_ACCEPTED',
      actorId: user.id,
      actorEmail: user.email,
      details: { role: user.role, invitationId: invitation.id },
    });

    await issueSession(user);
  } catch (err: any) {
    if (err?.digest?.startsWith('NEXT_REDIRECT')) {
      throw err;
    }
    console.error('Accept invite error:', err);
    return { error: err.message || 'Failed to accept invitation. Please try again.' };
  }

  redirect('/');
}
