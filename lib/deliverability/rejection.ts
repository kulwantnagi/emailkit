/**
 * Whether a refused send was about this one address, our account, or a passing problem.
 * A wrong "recipient" discards a good signup for ever, so it needs positive evidence that the
 * address itself is bad. Anything unclear is "unknown".
 */

export type RejectionKind = 'recipient' | 'account' | 'temporary' | 'unknown';

const ACCOUNT_STATUS = [401, 402, 403, 429];
const ACCOUNT_TYPE =
  /AccessDenied|AccountSuspended|SendingPaused|NotFound|UnrecognizedClient|InvalidSignature|SignatureDoesNotMatch|InvalidClientTokenId|Throttl|LimitExceeded|NotVerified/i;
// An SMTP 4xx reply ("451 4.3.0 ..." or "...: 421 ..."): try again later, whatever it says.
const SMTP_TEMPORARY = /\b4\d\d[ -]4\.\d+\.\d+|(^|: )4\d\d[ -]/;
// Our setup, our reputation, our message, or the sandbox (whose replies name the recipient too).
const ACCOUNT_TEXT =
  /not (all )?configured|not a valid AWS region|not verified|verify a domain|sandbox|testing emails|paused|suspended|disabled|not (yet )?activated|unauthori[sz]ed|api[- ]?key|credential|security token|signature|authentication|\b53[0-9]\b|quota|credit|sender|\bfrom\b|reply.?to|subject|relay(ing)? (access )?(denied|not permitted|prohibited)|unable to relay|\b5\.7\.\d+|blocked|block ?list|black ?list|spamhaus|policy|rate.?limit/i;
// SMTP says the address is bad, or the provider names the "to" field as invalid.
const RECIPIENT_TEXT =
  /\b5\.1\.[1236]\b|user unknown|no such user|mailbox (does not|doesn'?t) exist|invalid `to`|invalid to field|not valid in to\b|(invalid|valid address).*personalizations\.\d+\.to\b/i;

export function classifyRejection(
  result: { status?: number; error?: string; errorType?: string },
  recipient: string
): RejectionKind {
  // The address itself could contain any of these words.
  const text = (result.error ?? '').toLowerCase().split(recipient.toLowerCase()).join(' ');
  if (result.status !== undefined && ACCOUNT_STATUS.includes(result.status)) return 'account';
  if (ACCOUNT_TYPE.test(result.errorType ?? '')) return 'account';
  // SMTP replies carry no HTTP status; their code is in the text.
  if (result.status === undefined && SMTP_TEMPORARY.test(text)) return 'temporary';
  if (ACCOUNT_TEXT.test(text)) return 'account';
  return RECIPIENT_TEXT.test(text) ? 'recipient' : 'unknown';
}
