import type { DeliveryOrigin } from '@/lib/email/outbound';

/** Headers that let mailbox providers group our marketing mail (Gmail Feedback-ID, RFC 2919 List-Id). */

const clean = (value: string) => value.replace(/[^A-Za-z0-9-]/g, '');

/** The APP_URL hostname with dots as dashes; at most one DNS label long. */
function instanceOf(appUrl: string): string {
  return clean(new URL(appUrl).hostname.replace(/\./g, '-')).slice(0, 63);
}

/** `<sourceId>:<kind>:<instance>:emailkit`, grouped by campaign, sequence or workflow, never by email. */
export function feedbackId(origin: DeliveryOrigin, sourceId: string, appUrl: string): string {
  const source = clean(sourceId).slice(0, 40);
  const kind = origin.kind.toLowerCase();
  // Gmail's limit is 120 characters: the instance gives way. 11 = three colons and "emailkit".
  const instance = instanceOf(appUrl).slice(0, 120 - source.length - kind.length - 11);
  return `${source}:${kind}:${instance}:emailkit`;
}

/** The company name as an RFC 5322 phrase, kept to printable ASCII because SES refuses anything else. */
function phrase(name: string): string {
  if (/^[\x20-\x7e]*$/.test(name)) {
    const short = name.slice(0, 100).trim();
    return /^[A-Za-z0-9 !#$%&'*+/=?^_`{|}~-]*$/.test(short) ? short : `"${short.replace(/(["\\])/g, '\\$1')}"`;
  }
  // One encoded-word holds at most 75 characters, so 45 bytes of name.
  const encoder = new TextEncoder();
  let short = '';
  for (const char of name) {
    if (encoder.encode(short + char).length > 45) break;
    short += char;
  }
  return `=?UTF-8?B?${btoa(String.fromCharCode(...encoder.encode(short)))}?=`;
}

export function listId(companyName: string | null, appUrl: string): string {
  const id = `<newsletter.${instanceOf(appUrl)}>`;
  const name = (companyName ?? '').replace(/[\x00-\x1f\x7f\s]+/g, ' ').trim();
  return name ? `${phrase(name)} ${id}` : id;
}
