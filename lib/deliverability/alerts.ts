// Alerts raised by the deliverability checks. Task 6 fills these in (stored alert row + email);
// until then they do nothing, so callers can already be written against the final shape.

export type AlertKind =
  | 'campaign_paused'
  | 'sending_stopped'
  | 'blocklist'
  | 'postmaster_spam'
  | 'signup_hold'
  | 'confirmation_rate';

/** Raises (or refreshes) the alert with this key. */
export async function raiseAlert(_kind: AlertKind, _key: string, _message: string): Promise<void> {
  // Task 6.
}

/** Marks the alert with this key as resolved. */
export async function resolveAlert(_key: string): Promise<void> {
  // Task 6.
}
