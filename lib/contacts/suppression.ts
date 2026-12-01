import { db } from '@/lib/db';

/**
 * Suppression list: addresses that must not be emailed or quietly re-added,
 * kept even after the contact itself is deleted.
 */

export type SuppressionReason = 'UNSUBSCRIBED' | 'BOUNCED' | 'COMPLAINT' | 'MANUAL';

// A stronger reason is never replaced by a weaker one.
const STRENGTH: Record<SuppressionReason, number> = { UNSUBSCRIBED: 1, MANUAL: 2, BOUNCED: 3, COMPLAINT: 4 };

export function strongerReason(current: string | null | undefined, next: SuppressionReason): SuppressionReason {
  const known = current && current in STRENGTH ? (current as SuppressionReason) : null;
  return known && STRENGTH[known] >= STRENGTH[next] ? known : next;
}

const clean = (email: string) => email.trim().toLowerCase();

export async function suppress(email: string, reason: SuppressionReason): Promise<void> {
  const address = clean(email);
  if (!address) return;
  const existing = await db.suppression.findUnique({ where: { email: address } });
  if (!existing) {
    await db.suppression.create({ data: { email: address, reason } });
    return;
  }
  const final = strongerReason(existing.reason, reason);
  if (final !== existing.reason) {
    await db.suppression.update({ where: { email: address }, data: { reason: final } });
  }
}

export async function getSuppression(email: string) {
  return db.suppression.findUnique({ where: { email: clean(email) } });
}

/** Which of these addresses are suppressed. Queried in chunks to stay inside D1's parameter limit. */
export async function suppressedAmong(emails: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const unique = [...new Set(emails.map(clean).filter(Boolean))];
  for (let i = 0; i < unique.length; i += 80) {
    const rows = await db.suppression.findMany({
      where: { email: { in: unique.slice(i, i + 80) } },
      select: { email: true, reason: true },
    });
    for (const row of rows) found.set(row.email, row.reason);
  }
  return found;
}

/**
 * Reasons a signup form can never undo: a dead mailbox, a spam complaint, or an
 * address someone on the team said must never be emailed.
 */
export function isHardSuppression(reason: string | null | undefined): boolean {
  return reason === 'BOUNCED' || reason === 'COMPLAINT' || reason === 'MANUAL';
}

/**
 * Lifts a suppression when the person opts in again themselves.
 * Only their own earlier unsubscribe can be lifted this way.
 */
export async function liftForOptIn(email: string): Promise<boolean> {
  const existing = await getSuppression(email);
  if (!existing) return true;
  if (isHardSuppression(existing.reason)) return false;
  await db.suppression.delete({ where: { email: existing.email } });
  return true;
}
