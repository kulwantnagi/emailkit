import { SignJWT, jwtVerify } from 'jose';

/**
 * Short-lived proof that the holder just used an unsubscribe link for a contact.
 * /api/unsubscribe issues it; the feedback endpoint requires it, so survey answers
 * can't be written for a contact by someone who only knows their email address.
 *
 * The audience keeps it from ever being mistaken for a sign-in session token.
 */
const AUDIENCE = 'unsubscribe-feedback';

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || process.env.NEON_AUTH_COOKIE_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is not set');
  return new TextEncoder().encode(secret);
}

export async function createUnsubscribeFeedbackToken(contactId: string): Promise<string> {
  return await new SignJWT({ contactId })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(secretKey());
}

/** Returns the contact id the token was issued for, or null when it is missing, forged or expired. */
export async function verifyUnsubscribeFeedbackToken(token: unknown): Promise<string | null> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 1000) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'], audience: AUDIENCE });
    return typeof payload.contactId === 'string' ? payload.contactId : null;
  } catch {
    return null;
  }
}
