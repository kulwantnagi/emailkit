/**
 * Which send failures are worth another try. Only a provider throttling us, or a connection
 * refused before anything was written, qualifies: the email provably was not accepted.
 * Everything else, including every 5xx and every timeout, is final, because a send that might
 * have been accepted must never be repeated.
 */

export const RETRY_DELAYS_MIN = [1, 5, 15];
export const MAX_ATTEMPTS = 3;

const THROTTLE_TYPES = new Set(['TooManyRequestsException', 'Throttling', 'LimitExceededException']);
const THROTTLE_PHRASE = /maximum sending rate exceeded|rate exceeded|throttling|throttled|too many requests/i;
const EMAIL_ADDRESS = /[^\s@<>"']+@[^\s@<>"']+/g;

export interface SendErrorInfo {
  /** HTTP status of the provider's reply, or the SMTP response code of a 4xx reply. */
  status?: number;
  /** SES error type, e.g. Throttling. */
  type?: string;
  message?: string;
  /** Node error code, e.g. ECONNREFUSED. */
  code?: string;
}

/** Structured signals decide first; free text is only a fallback for a 4xx reply, never for a 5xx. */
export function isRetryableSendError(e: SendErrorInfo): boolean {
  if (e.status === 429) return true;
  if (e.type && THROTTLE_TYPES.has(e.type)) return true;
  if (e.code === 'ECONNREFUSED') return true;
  if (e.status === undefined || e.status < 400 || e.status >= 500) return false;
  // An address in the text (throttle@example.com) must not steer the decision.
  return THROTTLE_PHRASE.test((e.message ?? '').replace(EMAIL_ADDRESS, ' '));
}
