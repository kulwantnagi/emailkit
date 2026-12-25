/**
 * Sorts the text a mail server gives for a bounce into a kind, and makes a short version that is
 * safe to show in the app (no addresses, links, keys or IPs).
 */

export type BounceKind =
  | 'unsolicited'
  | 'blocklist'
  | 'mailbox_full'
  | 'abandoned'
  | 'no_such_user'
  | 'rate_limited'
  | 'other';

// Whole words only, so a word or name that merely contains one ("absorbs") does not match.
const BLOCKLIST = /\b(?:spamhaus|barracuda|spamcop|sorbs|uceprotect|surbl)\b|\bbl[ao]ck[\s-]?list(?:ed|s|ing)?\b/i;
const LIST_NAMES = /\b(?:spamhaus|barracuda|spamcop|sorbs|uceprotect|surbl)\b/i;

// The hosts of the known lists, as they appear in a refusal ("blocked using zen.spamhaus.org", a lookup
// link to www.spamhaus.org). Matched on whole hostnames before hosts are stripped from the text.
const LIST_HOSTS: Array<[string, RegExp]> = [
  ['spamhaus', /(?:^|\.)spamhaus\.(?:org|net)$/],
  ['barracuda', /(?:^|\.)barracuda(?:central|networks)?\.(?:org|com)$/],
  ['spamcop', /(?:^|\.)spamcop\.net$/],
  ['sorbs', /(?:^|\.)sorbs\.net$/],
  ['uceprotect', /(?:^|\.)uceprotect\.net$/],
  ['surbl', /(?:^|\.)surbl\.org$/],
];

const EMAIL = /[^\s<>"'(),;:[\]]+@[^\s<>"'(),;:[\]]+/g;
const URL_TEXT = /(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi;
// A hostname: two or more labels ending in a common generic TLD or a two-letter country TLD, in one
// case. Status codes such as 5.1.1 have no letters; an Exchange code such as RESOLVER.ADR.RecipientNotFound
// and two sentences run together ("user unknown.Please retry", "no such user.please") are not hosts.
const TLD = '(?:com|net|org|edu|gov|mil|int|info|biz|io|co|me|app|dev|email|online|site|xyz|cloud|tech|[a-z]{2})';
const HOST = new RegExp(
  `\\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+${TLD}\\b|\\b(?:[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?\\.)+${TLD.toUpperCase()}\\b`,
  'g'
);

/** The known list a hostname in the text belongs to, if any. */
function listFromHosts(value: string): string | undefined {
  const hosts = [
    ...(value.match(URL_TEXT) ?? []).map((u) => u.replace(/^https?:\/\//i, '').split(/[/?#:]/)[0]),
    ...(value.replace(EMAIL, ' ').match(HOST) ?? []),
  ];
  for (const host of hosts) {
    const name = host.toLowerCase().replace(/\.$/, '');
    for (const [list, pattern] of LIST_HOSTS) if (pattern.test(name)) return list;
  }
  return undefined;
}

/**
 * The text with email addresses, links and hostnames taken out, so an echoed recipient address
 * (jane@absorbshealth.com) or a relay host cannot match a pattern.
 */
function stripEchoes(value: string): string {
  return value.replace(EMAIL, ' ').replace(URL_TEXT, ' ').replace(HOST, ' ');
}

// Order matters: the first match wins. Run on the text with addresses and hosts stripped.
const PATTERNS: Array<[Exclude<BounceKind, 'blocklist' | 'other'>, RegExp]> = [
  ['rate_limited', /4\.7\.28|421-4\.7\.0|rate limited|too many|try again later|temporarily deferred/i],
  ['unsolicited', /5\.7\.1.*(unsolicited|spam)|550-5\.7\.1|policy reasons|bulk mail|message has been blocked|considered spam/i],
  ['abandoned', /inactive|disabled|abandoned|no longer (active|available)|account (has been )?suspended|mailbox unavailable.*inactive/i],
  ['mailbox_full', /5\.2\.2|4\.2\.2|mailbox\s*(is\s+)?full|over quota|quota exceeded|insufficient storage/i],
  [
    'no_such_user',
    /5\.1\.1|user unknown|unknown user|no such user|user not found|does not exist|recipient\s*not\s*found|invalid recipient|address rejected|mailbox unavailable|no such mailbox|\bno mailbox\b|does(?:n['’]t| not) have an?\b.{0,40}?\baccount\b/i,
  ],
];

/** True when the text says the mailbox itself is gone (no such user, abandoned). Such a bounce is never just a refusal. */
export function hasMailboxGoneSignal(text: string): boolean {
  const value = stripEchoes(text || '');
  return PATTERNS.some(([kind, pattern]) => (kind === 'no_such_user' || kind === 'abandoned') && pattern.test(value));
}

export function classifyBounce(text: string): { kind: BounceKind; list?: string } {
  const raw = text || '';
  const hostList = listFromHosts(raw);
  if (hostList) return { kind: 'blocklist', list: hostList };
  const value = stripEchoes(raw);
  if (BLOCKLIST.test(value)) {
    const list = value.match(LIST_NAMES)?.[0]?.toLowerCase();
    return list ? { kind: 'blocklist', list } : { kind: 'blocklist' };
  }
  for (const [kind, pattern] of PATTERNS) if (pattern.test(value)) return { kind };
  return { kind: 'other' };
}

/** What goes in EmailLog.bounceKind: `blocklist:<list>` for a named list, else the kind. */
export function bounceKindValue(text: string): string {
  const { kind, list } = classifyBounce(text);
  return kind === 'blocklist' && list ? `blocklist:${list}` : kind;
}

const MAX_REASON = 160;

/** An IPv6 address has `::`, or 4+ groups with a letter a-f or a group longer than 2 characters. A time like 10:30:15 does not. */
function isIPv6(candidate: string): boolean {
  if (candidate.includes('::')) return true;
  const groups = candidate.split(':');
  return groups.length >= 4 && (/[a-f]/i.test(candidate) || groups.some((g) => g.length > 2));
}

export function safeReason(text: string): string | null {
  const cleaned = (text || '')
    .replace(/[^\s<>"']+@[^\s<>"']+/g, ' ') // email addresses
    .replace(/(?:https?:\/\/|www\.)\S+/gi, ' ') // links
    .replace(/(^|\s)\/[\w./%~+-]+/g, ' ') // url paths
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, ' ') // IPv4
    .replace(/(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}/gi, (m) => (isIPv6(m) ? ' ' : m)) // IPv6
    .replace(/[A-Za-z0-9_-]{24,}/g, ' ') // keys and tokens
    .replace(/<\s*>|\[\s*\]|\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > MAX_REASON ? cleaned.slice(0, MAX_REASON).trimEnd() : cleaned;
}

/**
 * The one line shown for a recipient's stored error. Run on the server, so the provider's raw
 * text never reaches the browser. A bounce reads "Bounced: <reason>", or just "Bounced".
 */
export function displayReason(status: string, error: string | null | undefined): string | null {
  const raw = (error || '').replace(/^(Bounced|Soft bounce|Spam complaint):\s*/i, '');
  const safe = safeReason(raw);
  if (status === 'BOUNCED') return safe ? `Bounced: ${safe}` : 'Bounced';
  return safe;
}
