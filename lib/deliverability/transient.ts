/**
 * Which send failures are worth another try. Only a provider throttling us, or a connection
 * refused before anything was written, qualifies: the email provably was not accepted.
 * Everything else, including every 5xx and every timeout, is final, because a send that might
 * have been accepted must never be repeated.
 */

export const RETRY_DELAYS_MIN = [1, 5, 15];
export const MAX_ATTEMPTS = 3;

const THROTTLE_TYPES = new Set(['TooManyRequestsException', 'Throttling', 'LimitExceededException']);
const THROTTLE_MESSAGE = /maximum sending rate exceeded|rate exceeded|throttl/i;

export interface SendErrorInfo {
  /** HTTP status of the provider's reply. */
  status?: number;
  /** SES error type, e.g. Throttling. */
  type?: string;
  message?: string;
  /** Node error code, e.g. ECONNREFUSED. */
  code?: string;
}

export function isRetryableSendError(e: SendErrorInfo): boolean {
  if (e.status === 429) return true;
  if (e.type && THROTTLE_TYPES.has(e.type)) return true;
  if (e.code === 'ECONNREFUSED') return true;
  return Boolean(e.message && THROTTLE_MESSAGE.test(e.message));
}
