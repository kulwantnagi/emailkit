/**
 * The questions asked on the public unsubscribe page, and validation of the answers.
 * The stored value is the key; labels can be reworded without touching old rows.
 */

export const UNSUBSCRIBE_REASONS = [
  { key: 'too_many', label: 'I get too many emails' },
  { key: 'not_relevant', label: "The content isn't relevant to me" },
  { key: 'never_signed_up', label: 'I never signed up for this' },
  { key: 'no_longer_needed', label: 'I no longer need this' },
  { key: 'other', label: 'Something else' },
] as const;

export const PREFERRED_FREQUENCIES = [
  { key: 'weekly', label: 'Once a week' },
  { key: 'twice_monthly', label: 'Twice a month' },
  { key: 'monthly', label: 'Once a month' },
  { key: 'never', label: 'Not at all' },
] as const;

export const MAX_COMMENT_LENGTH = 1000;

export type UnsubscribeReason = (typeof UNSUBSCRIBE_REASONS)[number]['key'];
export type PreferredFrequency = (typeof PREFERRED_FREQUENCIES)[number]['key'];

export interface UnsubscribeFeedbackInput {
  reason: UnsubscribeReason;
  preferredFrequency: PreferredFrequency | null;
  comment: string | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns the normalised address, or null when the value is not a plausible email. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length === 0 || email.length > 254 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

/** Validates a submitted answer set. Returns an error message for the visitor when it is not usable. */
export function parseUnsubscribeFeedback(
  body: unknown
): { ok: true; value: UnsubscribeFeedbackInput } | { ok: false; error: string } {
  const data = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  const reason = UNSUBSCRIBE_REASONS.find((r) => r.key === data.reason)?.key;
  if (!reason) return { ok: false, error: 'Please choose a reason.' };

  let preferredFrequency: PreferredFrequency | null = null;
  if (data.preferredFrequency !== undefined && data.preferredFrequency !== null && data.preferredFrequency !== '') {
    const match = PREFERRED_FREQUENCIES.find((f) => f.key === data.preferredFrequency)?.key;
    if (!match) return { ok: false, error: 'That frequency option is not recognised.' };
    preferredFrequency = match;
  }

  let comment: string | null = null;
  if (data.comment !== undefined && data.comment !== null) {
    if (typeof data.comment !== 'string') return { ok: false, error: 'The comment must be text.' };
    const trimmed = data.comment.trim();
    if (trimmed.length > MAX_COMMENT_LENGTH) {
      return { ok: false, error: `Please keep your comment under ${MAX_COMMENT_LENGTH} characters.` };
    }
    comment = trimmed || null;
  }

  return { ok: true, value: { reason, preferredFrequency, comment } };
}
