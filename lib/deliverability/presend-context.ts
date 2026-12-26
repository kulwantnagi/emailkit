/**
 * Gathers what the pre-send checklist needs (the email as sent, the known merge fields,
 * the sender domain's records) and runs it. Server only.
 */
import { db } from '@/lib/db';
import { APP_URL, DEFAULT_FROM_EMAIL } from '@/lib/config/app';
import { emailHeaderLogo, getBrand } from '@/lib/brand/brand';
import { checkSenderDomain, domainOf, type DomainCheckItem } from '@/lib/email/domain-check';
import type { getEmailSettings } from '@/lib/email/delivery';
import { signUnsubscribeLinks, trackLinks } from '@/lib/email/links';
import { formatSenderAddress, renderForRecipient, SAMPLE_RECIPIENT } from '@/lib/email/render';
import { AVAILABLE_MERGE_FIELDS } from '@/lib/messaging/merge-fields';
import { LIMITS } from '@/lib/deliverability/limits';
import { runPresendChecks, type PresendCheck } from '@/lib/deliverability/presend';

export interface PresendDraft {
  subject: string;
  previewText: string | null;
  html: string;
  /** The campaign's own From address; the saved one is used without it. */
  fromEmail?: string | null;
}

type EmailSettings = Awaited<ReturnType<typeof getEmailSettings>>;

// A stand-in of the same length as a real delivery log id.
const SAMPLE_TRACKING_ID = 'c000000000000000000000000';

/**
 * Built-in tokens, `{{name}}` (an alias applyMergeFields also fills), and custom fields the newest
 * contacts have. Null when they cannot be read: that must never stop a send.
 */
async function knownMergeFields(): Promise<{ names: string[]; partial: boolean } | null> {
  let contacts: { customFields: unknown }[];
  try {
    contacts = await db.contact.findMany({
      select: { customFields: true },
      orderBy: { createdAt: 'desc' },
      take: LIMITS.PRESEND.contactSample,
    });
  } catch (error) {
    console.error('Could not read custom fields for the pre-send checks:', error);
    return null;
  }
  const custom = new Set<string>();
  for (const { customFields } of contacts) {
    if (customFields && typeof customFields === 'object' && !Array.isArray(customFields)) {
      for (const key of Object.keys(customFields)) custom.add(key);
    }
  }
  const names = [
    ...AVAILABLE_MERGE_FIELDS.map((field) => field.key.slice(2, -2)),
    'name',
    ...[...custom].flatMap((key) => [key, `custom.${key}`]),
  ];
  return { names, partial: contacts.length >= LIMITS.PRESEND.contactSample };
}

/** Null on any failure or timeout: a DNS problem must never block a send. */
async function domainChecks(fromEmail: string, provider: string): Promise<DomainCheckItem[] | null> {
  const domain = domainOf(fromEmail);
  if (!domain) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      checkSenderDomain(domain, provider),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), LIMITS.PRESEND.domainCheckTimeoutMs);
      }),
    ]);
  } catch (error) {
    console.error('Sender domain check failed:', error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The email with everything a real send adds, so the size check measures what Gmail receives. */
async function renderAsSent(draft: PresendDraft, settings: EmailSettings): Promise<string> {
  const html =
    settings.trackClicks === false
      ? draft.html
      : trackLinks(draft.html, { baseUrl: APP_URL, trackingId: SAMPLE_TRACKING_ID });
  const rendered = renderForRecipient({ subject: draft.subject, html, previewText: draft.previewText }, SAMPLE_RECIPIENT, {
    trackingId: SAMPLE_TRACKING_ID,
    baseUrl: APP_URL,
    trackOpens: settings.trackOpens !== false,
    senderAddress: formatSenderAddress(settings.companyName, settings.companyAddress),
    headerLogo: emailHeaderLogo(APP_URL, await getBrand(), settings.companyName || settings.fromName || ''),
  });
  return signUnsubscribeLinks(rendered.html, {
    baseUrl: APP_URL,
    recipientEmail: SAMPLE_RECIPIENT.email,
    trackingId: SAMPLE_TRACKING_ID,
  });
}

export async function checkDraft(draft: PresendDraft, settings: EmailSettings): Promise<PresendCheck[]> {
  const fromEmail = draft.fromEmail || settings.fromEmail || DEFAULT_FROM_EMAIL;
  const [renderedHtml, fields, domain] = await Promise.all([
    renderAsSent(draft, settings),
    knownMergeFields(),
    domainChecks(fromEmail, settings.provider),
  ]);
  return runPresendChecks({
    ...draft,
    fromEmail,
    renderedHtml,
    knownMergeFields: fields?.names ?? null,
    mergeFieldsPartial: fields?.partial,
    domainChecks: domain,
  });
}
