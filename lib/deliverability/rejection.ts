/**
 * Whether a send the provider refused was about this one address or about our account.
 * Anything about our account wins: a wrong "recipient" would discard good signups.
 */

export type RejectionKind = 'recipient' | 'account' | 'unknown';

const ACCOUNT_STATUS = [401, 402, 403, 429];
const ACCOUNT_TYPE =
  /AccessDenied|AccountSuspended|SendingPaused|NotFound|UnrecognizedClient|InvalidSignature|SignatureDoesNotMatch|InvalidClientTokenId|Throttl|LimitExceeded|NotVerified/i;
// Includes the sandbox and unverified-sender replies, which name the recipient too.
const ACCOUNT_TEXT =
  /not (all )?configured|not a valid AWS region|not verified|verify a domain|sandbox|testing emails|paused|suspended|disabled|not (yet )?activated|unauthori[sz]ed|api[- ]?key|credential|security token|signature|authentication|\b53[0-9]\b|quota|credit|sender|\bfrom\b/i;
const RECIPIENT_TEXT =
  /recipient|invalid `?to`?\b|`to`|in to\b|personalizations\.\d+\.to|invalid email|email (address )?(is )?(not valid|invalid)|illegal address|missing final '@domain'|domain contains|local address contains|blacklisted|suppress|user unknown|no such user|\b5\.1\.[1236]\b/i;

export function classifyRejection(
  result: { status?: number; error?: string; errorType?: string },
  recipient: string
): RejectionKind {
  const text = result.error ?? '';
  if (result.status !== undefined && ACCOUNT_STATUS.includes(result.status)) return 'account';
  if (ACCOUNT_TYPE.test(result.errorType ?? '')) return 'account';
  // The address itself could contain any of these words.
  const rest = text.toLowerCase().split(recipient.toLowerCase()).join(' ');
  if (ACCOUNT_TEXT.test(rest)) return 'account';
  if (result.status === 422 || RECIPIENT_TEXT.test(rest) || rest !== text.toLowerCase()) return 'recipient';
  return 'unknown';
}
