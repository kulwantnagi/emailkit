import { createHash } from 'node:crypto';
import { db } from '@/lib/db';

/**
 * Fixed-window rate limiting for public endpoints, stored in the database so it
 * holds across Cloudflare's short-lived worker instances.
 * The key is hashed, so no IP addresses are kept.
 */

export interface RateLimitRule {
  /** What is being limited, e.g. "form-submit". */
  name: string;
  limit: number;
  windowSeconds: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** Pure decision: given the stored window, what happens to this request. */
export function decide(
  stored: { windowStart: Date; count: number } | null,
  rule: Pick<RateLimitRule, 'limit' | 'windowSeconds'>,
  now: Date
): { allowed: boolean; reset: boolean; retryAfterSeconds: number } {
  const windowMs = rule.windowSeconds * 1000;
  if (!stored || now.getTime() - stored.windowStart.getTime() >= windowMs) {
    return { allowed: true, reset: true, retryAfterSeconds: 0 };
  }
  if (stored.count >= rule.limit) {
    const retry = Math.ceil((stored.windowStart.getTime() + windowMs - now.getTime()) / 1000);
    return { allowed: false, reset: false, retryAfterSeconds: Math.max(retry, 1) };
  }
  return { allowed: true, reset: false, retryAfterSeconds: 0 };
}

export function clientAddress(headers: Headers): string {
  const cf = headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf;

  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }

  return 'unknown';
}

/**
 * Counts this request against the rule. If the limiter itself fails (database
 * trouble), the request is allowed: a broken limiter must not take a signup form down.
 */
export async function rateLimit(rule: RateLimitRule, subject: string, now: Date = new Date()): Promise<RateLimitDecision> {
  const cleanSubject = String(subject).replace(/[\r\n\0]/g, '');
  const key = createHash('sha256').update(`${rule.name}\n${cleanSubject}`).digest('base64url').slice(0, 32);
  const windowOpened = new Date(now.getTime() - rule.windowSeconds * 1000);
  try {
    // Each step is a single conditional write, so two requests arriving together
    // can never both take the last place in a window.

    // 1. A window is running and has room: take a place in it.
    const counted = await db.rateLimit.updateMany({
      where: { key, windowStart: { gt: windowOpened }, count: { lt: rule.limit } },
      data: { count: { increment: 1 } },
    });
    if (counted.count === 1) return { allowed: true, retryAfterSeconds: 0 };

    // 2. The last window is over: start a new one.
    const restarted = await db.rateLimit.updateMany({
      where: { key, windowStart: { lte: windowOpened } },
      data: { windowStart: now, count: 1 },
    });
    if (restarted.count === 1) return { allowed: true, retryAfterSeconds: 0 };

    // 3. Never seen before: create it. Losing a race to create means someone else just did.
    const stored = await db.rateLimit.findUnique({ where: { key } });
    if (!stored) {
      try {
        await db.rateLimit.create({ data: { key, windowStart: now, count: 1 } });
        return { allowed: true, retryAfterSeconds: 0 };
      } catch {
        return rule.limit > 1 ? rateLimit(rule, subject, now) : { allowed: false, retryAfterSeconds: rule.windowSeconds };
      }
    }

    // 4. The window is running and full.
    const decision = decide(stored, rule, now);
    return decision.allowed
      ? rateLimit(rule, subject, now) // it emptied or expired between the steps above
      : { allowed: false, retryAfterSeconds: decision.retryAfterSeconds };
  } catch (error) {
    console.error('Rate limiter unavailable, allowing the request:', error);
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

/** Housekeeping, run from the scheduler: forget windows that ended long ago. */
export async function pruneRateLimits(now: Date = new Date()): Promise<void> {
  try {
    await db.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) } } });
  } catch (error) {
    console.error('Could not prune rate limit rows:', error);
  }
}

export const LIMITS = {
  formSubmit: { name: 'form-submit', limit: 8, windowSeconds: 60 },
  unsubscribe: { name: 'unsubscribe', limit: 30, windowSeconds: 60 },
  unsubscribeFeedback: { name: 'unsubscribe-feedback', limit: 10, windowSeconds: 60 },
  preferences: { name: 'preferences', limit: 10, windowSeconds: 60 },
  signIn: { name: 'sign-in', limit: 10, windowSeconds: 600 },
  signInAccount: { name: 'sign-in-account', limit: 25, windowSeconds: 600 },
  signInIp: { name: 'sign-in-ip', limit: 30, windowSeconds: 600 },
  // Owner setup, counted across every caller: the IP header can be forged off Cloudflare.
  ownerSetup: { name: 'owner-setup', limit: 20, windowSeconds: 3600 },
  passwordReset: { name: 'password-reset', limit: 3, windowSeconds: 900 },
  passwordResetAccount: { name: 'password-reset-account', limit: 5, windowSeconds: 900 },
  automationsWebhook: { name: 'automations-webhook', limit: 60, windowSeconds: 60 },
  leadsWebhook: { name: 'leads-webhook', limit: 120, windowSeconds: 60 },
} satisfies Record<string, RateLimitRule>;
