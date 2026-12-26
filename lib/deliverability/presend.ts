/**
 * The checklist run before a campaign is sent or scheduled. Pure: what it needs from
 * the database, settings and DNS is gathered in presend-context.ts.
 */
import { LIMITS, MAX_EMAIL_BYTES } from '@/lib/deliverability/limits';
import type { DomainCheckItem } from '@/lib/email/domain-check';
import { htmlToText } from '@/lib/email/plain-text';

export type PresendCheck = { id: string; severity: 'block' | 'warn'; message: string };

export interface PresendInput {
  subject: string;
  previewText: string | null;
  /** What the author wrote. */
  html: string;
  /** What a subscriber receives, footer included. */
  renderedHtml: string;
  fromEmail: string;
  /** Field names without braces; custom fields as both `name` and `custom.name`. */
  /** Null when the contacts could not be read: merge_unknown is skipped. */
  knownMergeFields: string[] | null;
  /** Only some contacts were read, so a field may exist that is not in the list: warn, don't block. */
  mergeFieldsPartial?: boolean;
  /** Null when the DNS records could not be looked up: those checks are skipped. */
  domainChecks: DomainCheckItem[] | null;
}

const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly']);
const LINK_HREF = /<(?:a|area)\b[^>]*?\shref\s*=\s*(["'])([\s\S]*?)\1/gi;

// Letters of any language, digits, spaces and . _ -
const FIELD_NAME = /^[\p{L}\p{M}\p{N}_.\- ]+$/u;

function listOf(tokens: string[]): string {
  const more = tokens.length > 5 ? ` and ${tokens.length - 5} more` : '';
  return `${tokens.slice(0, 5).join(', ')}${more}`;
}

function unknownFields(texts: string[], known: string[]): string[] {
  const names = new Set(known.map((name) => name.toLowerCase()));
  const unknown = new Set<string>();
  for (const text of texts) {
    for (const match of text.matchAll(/\{\{([^{}]*)\}\}/g)) {
      const name = match[1].trim();
      if (name && !names.has(name.toLowerCase())) unknown.add(`{{${name}}}`);
    }
  }
  return [...unknown];
}

function hostOf(href: string): string {
  try {
    return new URL(href.startsWith('//') ? `https:${href}` : href).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function hasBlock(checks: PresendCheck[]): boolean {
  return checks.some((check) => check.severity === 'block');
}

/** What the composer shows: a draft with no subject yet is not told off for leaving the fields empty. */
export function composerChecks(checks: PresendCheck[], subjectStarted: boolean): PresendCheck[] {
  if (subjectStarted) return checks;
  return checks.filter((check) => check.id !== 'subject_missing' && check.id !== 'preview_missing');
}

/** True when a block may come from the email's content, which a resend cannot edit. */
export function blocksContent(checks: PresendCheck[]): boolean {
  return checks.some((check) => check.severity === 'block' && (check.id === 'size' || check.id === 'merge_unknown'));
}

export function runPresendChecks(input: PresendInput): PresendCheck[] {
  const checks: PresendCheck[] = [];
  const block = (id: string, message: string) => checks.push({ id, severity: 'block', message });
  const warn = (id: string, message: string) => checks.push({ id, severity: 'warn', message });

  const subject = input.subject.trim();
  const state = (key: DomainCheckItem['key']) => input.domainChecks?.find((item) => item.key === key)?.state;
  const domain = input.fromEmail.split('@')[1] || 'your domain';
  const links = [...input.html.matchAll(LINK_HREF)].map((match) => match[2].trim());

  const bytes = new TextEncoder().encode(input.renderedHtml).length;
  if (bytes > MAX_EMAIL_BYTES) {
    block(
      'size',
      `The email is ${Math.ceil(bytes / 1000)} KB. Gmail cuts off large emails and hides the unsubscribe link. Shorten it to under ${MAX_EMAIL_BYTES / 1000} KB.`
    );
  }
  if (!subject) block('subject_missing', 'Add a subject line.');

  const braces = input.knownMergeFields
    ? unknownFields([input.subject, input.previewText || '', input.html], input.knownMergeFields)
    : [];
  // Template code such as {{#if x}} is not a field name: it may be there on purpose, so it only warns.
  const unknown = braces.filter((token) => FIELD_NAME.test(token.slice(2, -2)));
  const literal = braces.filter((token) => !FIELD_NAME.test(token.slice(2, -2)));
  if (literal.length > 0) {
    warn('merge_literal', `These are not merge fields and will be sent as written: ${listOf(literal)}.`);
  }
  if (unknown.length > 0) {
    const list = listOf(unknown);
    if (input.mergeFieldsPartial) {
      warn('merge_unknown', `Check these merge fields. No recently added contact has them: ${list}.`);
    } else {
      block('merge_unknown', `Fix or remove these merge fields, which no contact has: ${list}.`);
    }
  }

  if (state('dmarc') === 'fail') {
    block('dmarc_missing', `Add a DMARC record for ${domain}. See Settings → Domain.`);
  }
  if (state('spf') === 'fail' || state('dkim') === 'fail') {
    warn('spf_or_dkim', `SPF or DKIM is not set up for ${domain}. See Settings → Domain.`);
  }

  if (subject.length > LIMITS.PRESEND.subjectMaxChars) {
    warn('subject_long', `Shorten the subject to ${LIMITS.PRESEND.subjectMaxChars} characters or fewer.`);
  }
  if (!input.previewText?.trim()) warn('preview_missing', 'Add preview text.');

  // Link addresses are dropped first, so only words the reader sees are counted.
  const visible = htmlToText(input.html.replace(/<\/?a\b[^>]*>/gi, ''));
  if (/<img\b/i.test(input.html) && visible.length < LIMITS.PRESEND.minVisibleChars) {
    warn('image_only', 'Add more text. Emails that are mostly images often go to spam.');
  }
  if (links.some((href) => SHORTENERS.has(hostOf(href)))) {
    warn('shortener', 'Replace shortened links with the full address. Spam filters distrust them.');
  }
  if (links.some((href) => /^http:\/\//i.test(href))) {
    warn('http_link', 'Change http:// links to https://.');
  }

  return checks;
}
