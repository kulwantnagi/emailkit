import { applyMergeFields, type MergeContext } from '@/lib/messaging/merge-fields';
import { sanitizeEmailHtml } from '@/lib/email/sanitize';

/**
 * Pure rendering shared by the Outbound Email module and the editor preview,
 * so what the composer shows is what the subscriber gets.
 */

const UNSUBSCRIBE_MARKER = /\{\{\s*unsubscribeUrl\s*\}\}|\/api\/unsubscribe/i;

const FOOTER = `<div style="max-width: 600px; margin: 24px auto 0; padding-top: 16px; border-top: 1px solid #e2e8f0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 12px; color: #94a3b8; text-align: center;">
  <p style="margin: 0 0 6px;">You are receiving this email because you subscribed to our list.</p>
  <a href="{{unsubscribeUrl}}" style="color: #64748b; text-decoration: underline;">Unsubscribe</a>
</div>`;

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** One line for the bottom of an email: "Company · Street · City". Empty when nothing is set. */
export function formatSenderAddress(companyName?: string | null, companyAddress?: string | null): string {
  const parts = [companyName, ...(companyAddress || '').split(/\r?\n/)]
    .map((part) => (part || '').trim())
    .filter(Boolean);
  return parts.join(' · ');
}

function senderAddressBlock(address: string): string {
  return `<div style="max-width: 600px; margin: 12px auto 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 12px; color: #94a3b8; text-align: center;">${escapeHtml(address)}</div>`;
}

export interface HeaderLogo {
  src: string;
  alt: string;
  width: number;
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, '&#39;');
}

/** The logo block that heads an email, centred above the content. */
export function headerLogoBlock(logo: HeaderLogo): string {
  const width = Math.max(1, Math.round(logo.width));
  return `<div style="max-width: 600px; margin: 0 auto; padding: 24px 0 16px; text-align: center;"><img src="${escapeAttr(logo.src)}" alt="${escapeAttr(logo.alt)}" width="${width}" style="display: inline-block; width: ${width}px; max-width: 100%; height: auto; border: 0; outline: none; text-decoration: none;" /></div>`;
}

/** Puts a fragment straight after the opening <body> tag, or at the very start without one. */
export function insertAfterBodyOpen(html: string, fragment: string): string {
  const match = /<body\b[^>]*>/i.exec(html);
  if (!match) return fragment + html;
  const end = match.index + match[0].length;
  return html.slice(0, end) + fragment + html.slice(end);
}

function insertBeforeBodyClose(html: string, fragment: string): string {
  const idx = html.toLowerCase().lastIndexOf('</body>');
  return idx === -1 ? html + fragment : html.slice(0, idx) + fragment + html.slice(idx);
}

// Invisible characters that stop an inbox filling the rest of its preview line with body text.
const PREHEADER_PADDING = '&#847;&zwnj;&nbsp;'.repeat(100);

/** The preview text an inbox shows beside the subject, hidden in the email itself. */
function preheaderBlock(text: string): string {
  return `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(text)}${PREHEADER_PADDING}</div>`;
}

/** Pure rendering step: what a given recipient actually receives. */
export function renderForRecipient(
  message: { subject: string; html: string; previewText?: string | null },
  recipient: MergeContext,
  opts: { trackingId: string; baseUrl: string; trackOpens: boolean; senderAddress?: string; headerLogo?: HeaderLogo }
): { subject: string; html: string } {
  let html = message.html;
  if (!UNSUBSCRIBE_MARKER.test(html)) {
    html = insertBeforeBodyClose(html, FOOTER);
  }

  html = applyMergeFields(html, recipient, { html: true });

  // Added after merge fields so an address can never be read as one.
  if (opts.headerLogo) {
    html = insertAfterBodyOpen(html, headerLogoBlock(opts.headerLogo));
  }
  // Inserted after the logo so that it ends up above it, first in the body.
  const previewText = applyMergeFields(message.previewText || '', recipient).trim();
  if (previewText) {
    html = insertAfterBodyOpen(html, preheaderBlock(previewText));
  }
  if (opts.senderAddress) {
    html = insertBeforeBodyClose(html, senderAddressBlock(opts.senderAddress));
  }

  if (opts.trackOpens) {
    const pixel = `<img src="${opts.baseUrl}/api/track/open/${opts.trackingId}" width="1" height="1" alt="" style="display:none;width:1px;height:1px;border:0;" />`;
    html = insertBeforeBodyClose(html, pixel);
  }

  return { subject: applyMergeFields(message.subject, recipient), html };
}


export const SAMPLE_RECIPIENT: MergeContext = {
  email: 'alex@example.com',
  firstName: 'Alex',
  lastName: 'Smith',
  phone: '+1234567890',
  customFields: {},
};

/** The email as a sample subscriber would see it (no tracking pixel, sanitized for safe preview). */
export function previewHtml(html: string, options: { headerLogo?: HeaderLogo } = {}): string {
  const rendered = renderForRecipient({ subject: '', html }, SAMPLE_RECIPIENT, {
    trackingId: '',
    baseUrl: '',
    trackOpens: false,
    headerLogo: options.headerLogo,
  }).html;
  return sanitizeEmailHtml(rendered);
}
