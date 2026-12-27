/**
 * Whether a refused send was about this one address, our account, or a passing problem.
 * A wrong "recipient" discards a good signup for ever, so it needs positive evidence that the
 * address itself is bad. Anything unclear is "unknown".
 */

export type RejectionKind = 'recipient' | 'account' | 'temporary' | 'unknown';

const ACCOUNT_STATUS = [401, 402, 403, 429];
const ACCOUNT_TYPE =
  /AccessDenied|AccountSuspended|SendingPaused|NotFound|UnrecognizedClient|InvalidSignature|SignatureDoesNotMatch|InvalidClientTokenId|Throttl|LimitExceeded|NotVerified/i;

/**
 * An SMTP enhanced status code ("5.1.1") as its own token: at the start, after whitespace, a
 * multiline reply code ("550-"), or an opening "(", "(#", "[" or "#", and not followed by another
 * digit (")" and "]" may follow), so "10.5.1.2" or a link like "/5.1.1/" is not one.
 */
const enhanced = (code: string) => `(?:(?<=^|[\\s(\\[#])|(?<=\\b\\d{3}-))${code}(?![\\w]|\\.\\d)`;
/** The same, only when written in brackets: "(#4.3.0)", "[4.2.1]". */
const bracketed = (code: string) => `(?<=[(\\[#])${code}(?=[)\\]]|$|\\s)`;
const re = (source: string, flags = 'i') => new RegExp(source, flags);

// An SMTP 4xx reply ("451 4.3.0 ..." or "...: 421 ..."): try again later, whatever it says.
const SMTP_TEMPORARY = re(
  `(?<=^|\\s|:)4\\d\\d[ -]${enhanced('4\\.\\d{1,3}\\.\\d{1,3}')}|(^|: )4\\d\\d[ -]|${bracketed('4\\.\\d{1,3}\\.\\d{1,3}')}`
);
// x.1.7 and x.1.8: our sender address or domain is bad, whether the reply is 4xx or 5xx.
const SENDER_CODE = re(enhanced('[45]\\.1\\.[78]'));
// Our setup, our reputation, our message, or the sandbox (whose replies name the recipient too).
const ACCOUNT_TEXT = re(
  `not (all )?configured|not a valid AWS region|not verified|verify a domain|sandbox|testing emails|paused|suspended|disabled|not (yet )?activated|unauthori[sz]ed|api[- ]?key|credential|security token|signature|authentication|\\b53[0-9]\\b|quota|credit|sender|\\bfrom\\b|reply.?to|subject|relay(ing)? (access )?(denied|not permitted|prohibited)|unable to relay|${enhanced('5\\.7\\.\\d{1,3}')}|blocked|block ?list|black ?list|spamhaus|policy|rate.?limit`
);
// SMTP says the address is bad, or the provider names the "to" field as invalid.
const RECIPIENT_TEXT = re(
  `${enhanced('5\\.1\\.[1236]')}|user unknown|no such user|mailbox (does not|doesn'?t) exist|invalid \`to\`|invalid to field|not valid in to\\b|(invalid|valid address).*personalizations\\.\\d+\\.to\\b`
);

// A 4xx about the connection or our sending as a whole: 421, a 4.7.x policy code, or throttling.
const DEFERRAL_CONNECTION = re(
  `(?<=^|\\s|:)421\\b|${enhanced('4\\.7\\.\\d{1,3}')}|rate.?limit|throttl|too many (connections|messages|requests|recipients)`
);
// A 4xx about one mailbox: the recipient's address (4.1.1, 4.1.2, 4.1.3, 4.1.6) or mailbox (4.2.x).
const DEFERRAL_MAILBOX = re(enhanced('4\\.(1\\.[1236]|2\\.\\d{1,3})'));
// The reply came at RCPT TO, the recipient stage.
const RCPT_STAGE = /all recipients were rejected|recipient address rejected|\brcpt\b/i;

export function classifyRejection(
  result: { status?: number; error?: string; errorType?: string },
  recipient: string
): RejectionKind {
  // The address itself could contain any of these words.
  const text = (result.error ?? '').toLowerCase().split(recipient.toLowerCase()).join(' ');
  if (result.status !== undefined && ACCOUNT_STATUS.includes(result.status)) return 'account';
  if (ACCOUNT_TYPE.test(result.errorType ?? '')) return 'account';
  if (SENDER_CODE.test(text)) return 'account';
  // SMTP replies carry no HTTP status; their code is in the text.
  if (result.status === undefined && SMTP_TEMPORARY.test(text)) return 'temporary';
  if (ACCOUNT_TEXT.test(text)) return 'account';
  return RECIPIENT_TEXT.test(text) ? 'recipient' : 'unknown';
}

/**
 * For a 'temporary' rejection: whether it concerns this one recipient (greylisted, mailbox full),
 * so the others can still be sent, or the connection or our account, so the batch should stop.
 * Anything unclear is 'connection': it stops the batch but never counts against the contact.
 */
export function deferralScope(result: { error?: string }, recipient: string): 'recipient' | 'connection' {
  const error = (result.error ?? '').toLowerCase();
  const address = recipient.toLowerCase();
  const text = error.split(address).join(' ');
  if (DEFERRAL_CONNECTION.test(text) || SENDER_CODE.test(text)) return 'connection';
  if (DEFERRAL_MAILBOX.test(text)) return 'recipient';
  return RCPT_STAGE.test(text) && error.includes(address) ? 'recipient' : 'connection';
}
