'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { verifyPassword } from '@/lib/auth/password';
import { issueSession } from '@/lib/auth/server-session';
import { headers } from 'next/headers';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';
import { logAuditEvent } from '@/lib/audit/audit-logger';

function extractCredentials(arg1: any, arg2?: any): { email?: string; password?: string } {
  const candidates = [arg2, arg1].filter(Boolean);
  for (const item of candidates) {
    if (typeof item === 'object') {
      if (typeof (item as any).get === 'function') {
        const email = ((item as FormData).get('email') as string)?.trim().toLowerCase();
        const password = (item as FormData).get('password') as string;
        if (email !== undefined || password !== undefined) return { email, password };
      } else {
        const email = (item.email as string)?.trim().toLowerCase();
        const password = item.password as string;
        if (email !== undefined || password !== undefined) return { email, password };
      }
    }
  }
  return {};
}

export async function signInWithEmail(
  prevOrFormData: any,
  maybeFormData?: any
) {
  try {
    const { email, password } = extractCredentials(prevOrFormData, maybeFormData);

    if (!email || !password) {
      return { error: 'Please enter both your email and password.' };
    }

    const ip = clientAddress(await headers());

    // Multi-layer brute force protection (SOC 2 CC6.1 / ISO 27001 A.8.5):
    // 1. IP-level spray rate limit
    const ipLimit = await rateLimit(LIMITS.signInIp, ip);
    if (!ipLimit.allowed) {
      logAuditEvent({
        action: 'AUTH_RATE_LIMITED',
        actorId: 'anonymous',
        actorEmail: email,
        ip,
        details: { reason: 'IP rate limit exceeded' },
      });
      return { error: 'Too many sign-in attempts from this network. Please wait a few minutes and try again.' };
    }

    // 2. Account-level distributed brute-force limit
    const accountLimit = await rateLimit(LIMITS.signInAccount, email);
    if (!accountLimit.allowed) {
      logAuditEvent({
        action: 'AUTH_RATE_LIMITED',
        actorId: 'anonymous',
        actorEmail: email,
        ip,
        details: { reason: 'Account rate limit exceeded' },
      });
      return { error: 'Too many sign-in attempts for this account. Please wait a few minutes and try again.' };
    }

    // 3. IP:email targeted credential guessing limit
    const limit = await rateLimit(LIMITS.signIn, `${ip}:${email}`);
    if (!limit.allowed) {
      logAuditEvent({
        action: 'AUTH_RATE_LIMITED',
        actorId: 'anonymous',
        actorEmail: email,
        ip,
        details: { reason: 'Targeted IP:email rate limit exceeded' },
      });
      return { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' };
    }

    const user = await db.user.findUnique({
      where: { email },
      include: { accounts: true },
    });

    if (!user || user.banned) {
      logAuditEvent({
        action: 'AUTH_LOGIN_FAILURE',
        actorId: 'unknown',
        actorEmail: email,
        ip,
        details: { reason: user?.banned ? 'User banned' : 'User not found' },
      });
      return { error: 'Invalid email or password. Please try again.' };
    }

    const hash = user.passwordHash || user.accounts?.[0]?.password;
    if (!hash) {
      logAuditEvent({
        action: 'AUTH_LOGIN_FAILURE',
        actorId: user.id,
        actorEmail: user.email,
        ip,
        details: { reason: 'No password set' },
      });
      return { error: 'No password set for this account. Please contact your administrator.' };
    }

    const isValid = await verifyPassword(password, hash);
    if (!isValid) {
      logAuditEvent({
        action: 'AUTH_LOGIN_FAILURE',
        actorId: user.id,
        actorEmail: user.email,
        ip,
        details: { reason: 'Invalid password' },
      });
      return { error: 'Invalid email or password. Please try again.' };
    }

    logAuditEvent({
      action: 'AUTH_LOGIN_SUCCESS',
      actorId: user.id,
      actorEmail: user.email,
      ip,
    });

    await issueSession(user);
  } catch (err: any) {
    if (err?.digest?.startsWith('NEXT_REDIRECT') || err?.message === 'NEXT_REDIRECT') {
      throw err;
    }
    console.error('Sign-in error:', err);
    return { error: err.message || 'An error occurred during sign-in. Please try again.' };
  }

  redirect('/');
}
