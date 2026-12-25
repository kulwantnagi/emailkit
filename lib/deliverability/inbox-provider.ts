/**
 * Which mailbox provider an address belongs to, judged by its domain only.
 * Google Workspace and Microsoft 365 company domains stay 'other': telling them apart
 * needs an MX lookup, which this app does not do.
 *
 * Keep prisma/migrations/0019_inbox_provider.sql in step with these rules: it backfills old rows with the same CASE.
 */
export type InboxProvider = 'gmail' | 'outlook' | 'yahoo' | 'icloud' | 'other';

/** Fixed display order. */
export const INBOX_PROVIDERS: readonly InboxProvider[] = ['gmail', 'outlook', 'yahoo', 'icloud', 'other'];

export const INBOX_PROVIDER_LABELS: Record<InboxProvider, string> = {
  gmail: 'Gmail',
  outlook: 'Outlook',
  yahoo: 'Yahoo',
  icloud: 'iCloud',
  other: 'Other',
};

/** A Map, not an object: a domain like 'constructor' or '__proto__' must not match an inherited key. */
const EXACT = new Map<string, InboxProvider>(Object.entries({
  'gmail.com': 'gmail',
  'googlemail.com': 'gmail',
  'msn.com': 'outlook',
  'ymail.com': 'yahoo',
  'rocketmail.com': 'yahoo',
  'aol.com': 'yahoo',
  'icloud.com': 'icloud',
  'me.com': 'icloud',
  'mac.com': 'icloud',
} as Record<string, InboxProvider>));

/** Families that exist under many country endings, e.g. hotmail.co.uk. */
const PREFIXES: Array<[string, InboxProvider]> = [
  ['outlook.', 'outlook'],
  ['hotmail.', 'outlook'],
  ['live.', 'outlook'],
  ['yahoo.', 'yahoo'],
];

export function inboxProviderOf(email: string): InboxProvider {
  const at = email.lastIndexOf('@');
  if (at < 0) return 'other';
  const domain = email.slice(at + 1).trim().toLowerCase();
  const exact = EXACT.get(domain);
  if (exact) return exact;
  for (const [prefix, provider] of PREFIXES) {
    if (domain.startsWith(prefix) && domain.length > prefix.length) return provider;
  }
  return 'other';
}
