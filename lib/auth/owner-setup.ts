import { timingSafeEqual } from 'node:crypto';
import { isPrimaryOwner } from '@/lib/auth/roles';

/**
 * First-run setup: a fresh install has no users, and sign-up is invite-only, so the
 * first account (the Super Admin) is created here instead. It is open only while
 * the database has no users, only for an address in NEXT_PUBLIC_PRIMARY_OWNER_EMAIL,
 * and only with the setup key (the server's CRON_SECRET): the owner email ships in
 * the public bundle, so the key is what proves the person has the server's settings.
 */

export const MIN_SETUP_KEY_LENGTH = 24;

/** The setup key, or '' when CRON_SECRET is missing, a placeholder, or too short to be safe. */
export function setupKey(): string {
  const key = (process.env.CRON_SECRET || '').trim();
  if (key.length < MIN_SETUP_KEY_LENGTH || /^replace-with/i.test(key)) return '';
  return key;
}

function sameSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type SetupCheck = { ok: true } | { ok: false; error: string };

/** Everything except the password rules, which the caller checks with validatePasswordStrength. */
export function checkOwnerSetup(input: { userCount: number; email: string; key: string }): SetupCheck {
  if (input.userCount > 0) {
    return { ok: false, error: 'Setup is already complete. Sign in, or ask your Super Admin for an invitation.' };
  }
  const expected = setupKey();
  if (!expected) {
    return { ok: false, error: `Setup is not available: CRON_SECRET on the server is missing, a placeholder, or shorter than ${MIN_SETUP_KEY_LENGTH} characters.` };
  }
  if (!(process.env.NEXT_PUBLIC_PRIMARY_OWNER_EMAIL || process.env.PRIMARY_OWNER_EMAIL || '').trim()) {
    return { ok: false, error: 'Setup is not available: NEXT_PUBLIC_PRIMARY_OWNER_EMAIL is not set on the server.' };
  }
  if (!sameSecret(input.key.trim(), expected)) {
    return { ok: false, error: 'The setup key is not correct.' };
  }
  if (!isPrimaryOwner(input.email)) {
    return { ok: false, error: 'This email is not the owner email set on the server (NEXT_PUBLIC_PRIMARY_OWNER_EMAIL).' };
  }
  return { ok: true };
}
