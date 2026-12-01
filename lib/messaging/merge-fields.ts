import { APP_URL } from '@/lib/config/app';

export interface MergeContext {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  customFields?: Record<string, any> | null;
}

export const AVAILABLE_MERGE_FIELDS = [
  { key: '{{firstName}}', label: 'First Name', example: 'Alex' },
  { key: '{{lastName}}', label: 'Last Name', example: 'Smith' },
  { key: '{{email}}', label: 'Email Address', example: 'alex@example.com' },
  { key: '{{phone}}', label: 'Phone Number', example: '+1234567890' },
  { key: '{{currentYear}}', label: 'Current Year', example: String(new Date().getFullYear()) },
  { key: '{{unsubscribeUrl}}', label: 'Unsubscribe Link', example: `${APP_URL}/unsubscribe` },
  { key: '{{preferencesUrl}}', label: 'Email Preferences Link', example: `${APP_URL}/preferences` },
];

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Fills in {{merge fields}}. Pass `html: true` for an email body: subscriber-supplied
 * values (names, custom fields) are then HTML-escaped, so a value can never add
 * markup or links to the email. Leave it off for plain text such as a subject line.
 */
export function applyMergeFields(content: string, ctx: MergeContext, opts: { html?: boolean } = {}): string {
  if (!content) return '';

  const safe = (value: string) => (opts.html ? escapeHtml(value) : value);
  const firstName = safe(ctx.firstName || 'there');
  const lastName = safe(ctx.lastName || '');
  const email = safe(ctx.email || '');
  const phone = safe(ctx.phone || '');
  const currentYear = String(new Date().getFullYear());
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || APP_URL).replace(/\/+$/, '');
  const unsubscribeUrl = `${baseUrl}/api/unsubscribe?email=${encodeURIComponent(ctx.email || '')}`;
  const preferencesUrl = `${baseUrl}/preferences?email=${encodeURIComponent(ctx.email || '')}`;

  // Function replacers, so "$&" and similar in a value are never treated as patterns.
  let result = content
    .replace(/\{\{\s*firstName\s*\}\}/gi, () => firstName)
    .replace(/\{\{\s*lastName\s*\}\}/gi, () => lastName)
    .replace(/\{\{\s*name\s*\}\}/gi, () => firstName)
    .replace(/\{\{\s*email\s*\}\}/gi, () => email)
    .replace(/\{\{\s*phone\s*\}\}/gi, () => phone)
    .replace(/\{\{\s*currentYear\s*\}\}/gi, () => currentYear)
    .replace(/\{\{\s*unsubscribeUrl\s*\}\}/gi, () => unsubscribeUrl)
    .replace(/\{\{\s*preferencesUrl\s*\}\}/gi, () => preferencesUrl);

  // Custom fields interpolation: supports both {{custom.fieldName}} and {{fieldName}}
  if (ctx.customFields) {
    for (const [key, value] of Object.entries(ctx.customFields)) {
      if (value !== undefined && value !== null) {
        // Safe escape for regex key
        const safeKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const customRegex = new RegExp(`\\{\\{\\s*custom\\.${safeKey}\\s*\\}\\}`, 'gi');
        const directRegex = new RegExp(`\\{\\{\\s*${safeKey}\\s*\\}\\}`, 'gi');
        const text = safe(String(value));
        result = result.replace(customRegex, () => text).replace(directRegex, () => text);
      }
    }
  }

  return result;
}
