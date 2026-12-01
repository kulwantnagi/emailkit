import { cookies } from 'next/headers';
import { createHash } from 'node:crypto';
import { db } from '@/lib/db';
import { AUTH_COOKIE_NAME, createSessionToken, verifySessionToken } from './session';
import { normalizeRole, isSuperAdmin, isAdmin, type RoleType } from './roles';

export function credentialFingerprint(passwordHash: string | null | undefined): string {
  return createHash('sha256').update(passwordHash || 'no-pwd').digest('base64url').slice(0, 16);
}

export interface AppUserSession {
  session: {
    id: string;
    userId: string;
    expiresAt: string;
  };
  user: {
    id: string;
    email: string;
    name?: string | null;
    role: RoleType;
    isSuperAdmin: boolean;
    isAdmin: boolean;
  };
}

export async function getServerSession(): Promise<AppUserSession | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    if (!token) {
      return null;
    }

    const payload = await verifySessionToken(token);
    if (!payload?.userId) {
      return null;
    }

    // Fetch live user record to ensure role, ban status, and password version are up to date
    const user = await db.user.findUnique({
      where: { id: payload.userId },
      select: { id: true, email: true, name: true, role: true, banned: true, passwordHash: true },
    });

    if (!user || user.banned) {
      return null;
    }

    // Invalidate session if password was changed/reset after token issuance
    if (payload.v && payload.v !== credentialFingerprint(user.passwordHash)) {
      return null;
    }

    const liveRole = normalizeRole(user.role);

    return {
      session: {
        id: payload.userId,
        userId: payload.userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: liveRole,
        isSuperAdmin: isSuperAdmin(liveRole),
        isAdmin: isAdmin(liveRole),
      },
    };
  } catch (error) {
    console.error('Error fetching server session:', error);
    return null;
  }
}

const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/** Signs a session token for the user and sets it as the auth cookie. */
export async function issueSession(user: {
  id: string;
  email: string;
  role: string;
  name?: string | null;
  passwordHash?: string | null;
}): Promise<void> {
  const token = await createSessionToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    v: credentialFingerprint(user.passwordHash),
  });
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}
