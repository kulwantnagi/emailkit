import { SIGNUP_LIMITS } from './limits';

// Cloudflare Turnstile, the "are you a robot" check on signup forms.

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TOKEN_MAX = 2048; // Cloudflare's longest token
/** Refusals that say our setup or Cloudflare is at fault, not the visitor. */
const OUR_FAULT = ['missing-input-secret', 'invalid-input-secret', 'internal-error'];

export async function verifyTurnstile(
  token: string | null,
  ip: string | null,
  secret: string,
  fetcher: typeof fetch = fetch
): Promise<'pass' | 'fail' | 'error'> {
  if (!token || token.length > TOKEN_MAX) return 'fail';
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set('remoteip', ip);
    const res = await fetcher(SITEVERIFY, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(SIGNUP_LIMITS.turnstileTimeoutMs),
    });
    if (!res.ok) return 'error';
    const data = (await res.json()) as { success?: unknown; 'error-codes'?: unknown };
    if (data?.success === true) return 'pass';
    if (data?.success !== false) return 'error';
    const codes = Array.isArray(data['error-codes']) ? data['error-codes'].map(String) : [];
    if (codes.some((code) => OUR_FAULT.includes(code))) {
      console.error('Turnstile is not set up correctly:', codes.join(', '));
      return 'error';
    }
    return 'fail';
  } catch (error) {
    console.error('Turnstile check failed:', error instanceof Error ? error.message : 'unknown error');
    return 'error';
  }
}
