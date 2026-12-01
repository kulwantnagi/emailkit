import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { MIN_PASSWORD_LENGTH, validatePasswordStrength } from './password-rules';

/**
 * Password reset tokens. A token is good for one hour and for one use: it carries
 * a fingerprint of the password it was issued against, so it stops working the
 * moment the password changes. Nothing needs to be stored.
 *
 * The audience keeps it from being accepted as a sign-in session.
 */
const AUDIENCE = 'password-reset';
export { MIN_PASSWORD_LENGTH, validatePasswordStrength };

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || process.env.NEON_AUTH_COOKIE_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is not set');
  return new TextEncoder().encode(secret);
}

export function passwordFingerprint(passwordHash: string | null | undefined): string {
  return createHash('sha256').update(passwordHash || 'no-password').digest('base64url').slice(0, 16);
}

export async function createPasswordResetToken(user: { id: string; passwordHash?: string | null }): Promise<string> {
  return await new SignJWT({ uid: user.id, v: passwordFingerprint(user.passwordHash) })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secretKey());
}

export async function readPasswordResetToken(token: unknown): Promise<{ userId: string; fingerprint: string } | null> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 1000) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'], audience: AUDIENCE });
    if (typeof payload.uid !== 'string' || typeof payload.v !== 'string') return null;
    return { userId: payload.uid, fingerprint: payload.v };
  } catch {
    return null;
  }
}

/** Returns a message when the new password is not acceptable. */
export function passwordProblem(password: unknown, confirm?: unknown): string | null {
  const result = validatePasswordStrength(password, confirm);
  return result.problem;
}
