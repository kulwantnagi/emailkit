import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Server-side link handling for outgoing email: signatures for links that act on
 * someone's behalf, and the rewrite that routes clicks through the click tracker.
 *
 * Signatures stop the tracker being used as an open redirect, and prove an
 * unsubscribe link came out of an email we sent to that address.
 */

type LinkPurpose = 'click' | 'unsubscribe' | 'webhook' | 'confirm' | 'keep' | 'trigger';

function secret(): string {
  const value = process.env.AUTH_SECRET || process.env.NEON_AUTH_COOKIE_SECRET;
  if (!value) throw new Error('AUTH_SECRET is not set');
  return value;
}

export function signLink(purpose: LinkPurpose, ...parts: string[]): string {
  return createHmac('sha256', secret())
    .update(['email-link', purpose, ...parts].join('\n'))
    .digest('base64url')
    .slice(0, 22); // 128 bits
}

export function verifyLink(signature: unknown, purpose: LinkPurpose, ...parts: string[]): boolean {
  if (typeof signature !== 'string' || signature.length === 0) return false;
  try {
    const expected = Buffer.from(signLink(purpose, ...parts));
    const provided = Buffer.from(signature);
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  } catch {
    return false;
  }
}

const ANCHOR_HREF = /(<a\b[^>]*?\bhref\s*=\s*)(["'])([\s\S]*?)\2/gi;

const decodeAttr = (value: string) => value.replace(/&amp;|&#38;|&#x26;/gi, '&').trim();
const encodeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

function isUnsubscribeLink(url: URL): boolean {
  return url.pathname === '/api/unsubscribe';
}

/** Links that act for one subscriber and so carry a signature for their address. */
function isRecipientLink(url: URL): boolean {
  return isUnsubscribeLink(url) || url.pathname === '/preferences';
}

/** The address a mail app calls for one-click unsubscribe (List-Unsubscribe header). */
export function oneClickUnsubscribeUrl(baseUrl: string, email: string, trackingId: string): string {
  const clean = email.trim().toLowerCase();
  const url = new URL('/api/unsubscribe', baseUrl);
  url.searchParams.set('email', clean);
  if (trackingId) url.searchParams.set('m', trackingId);
  url.searchParams.set('s', signLink('unsubscribe', clean));
  return url.toString();
}

/** Secret path segment that proves a webhook call comes from the provider you configured. */
export function webhookToken(): string {
  return signLink('webhook', 'delivery-events');
}

/** Secret token for authenticating inbound lead webhooks (Zapier, Pabbly, Make, etc.). */
export function leadsWebhookToken(): string {
  return signLink('webhook', 'leads-inbound');
}

/** Links that already do their own counting, or belong to the tracker itself. */
function isOwnTrackedLink(url: URL, baseUrl: string): boolean {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return false;
  }
  if (url.host !== base.host) return false;
  // /api/keep is left direct, so a scanner following tracked links never counts as the reader engaging with it.
  return url.pathname.startsWith('/l/') || url.pathname.startsWith('/api/track/') || url.pathname === '/api/keep';
}

function sameHost(url: URL, baseUrl: string): boolean {
  try {
    return url.host === new URL(baseUrl).host;
  } catch {
    return false;
  }
}

/**
 * Routes the links in an email template through /api/track/click.
 *
 * Runs on the author's template BEFORE merge fields are filled in, so only links the
 * author wrote are ever signed; nothing a subscriber typed into a form can become one.
 * Links that contain a merge field, mailto:, tel:, anchors, unsubscribe links and link
 * triggers (/l/…) are left alone. On any failure the template is returned untouched:
 * tracking must never stop a send.
 */
export function trackLinks(templateHtml: string, opts: { baseUrl: string; trackingId: string }): string {
  if (!opts.trackingId) return templateHtml;
  try {
    return templateHtml.replace(ANCHOR_HREF, (match, prefix: string, quote: string, rawHref: string) => {
      const href = decodeAttr(rawHref);
      if (!/^https?:\/\//i.test(href) || href.includes('{{')) return match;

      let url: URL;
      try {
        url = new URL(href);
      } catch {
        return match;
      }
      if (isRecipientLink(url) || isOwnTrackedLink(url, opts.baseUrl)) return match;

      const tracked =
        `${opts.baseUrl}/api/track/click/${encodeURIComponent(opts.trackingId)}` +
        `?u=${encodeURIComponent(href)}&s=${signLink('click', opts.trackingId, href)}`;
      return `${prefix}${quote}${encodeAttr(tracked)}${quote}`;
    });
  } catch (error) {
    console.error('Click tracking failed; sending the email with its original links:', error);
    return templateHtml;
  }
}

/**
 * Signs the unsubscribe links, and link triggers (/l/…?c=), in a finished email. Only a
 * link on this app's own address that acts for the recipient themselves is signed, so an
 * email can never carry a valid signature for somebody else.
 */
export function signUnsubscribeLinks(
  html: string,
  opts: { baseUrl: string; recipientEmail: string; trackingId?: string; contactId?: string | null }
): string {
  const recipient = opts.recipientEmail.trim().toLowerCase();
  if (!recipient) return html;
  try {
    return html.replace(ANCHOR_HREF, (match, prefix: string, quote: string, rawHref: string) => {
      const href = decodeAttr(rawHref);
      if (!/^https?:\/\//i.test(href)) return match;

      let url: URL;
      try {
        url = new URL(href);
      } catch {
        return match;
      }
      if (!sameHost(url, opts.baseUrl) || url.searchParams.has('s')) return match;

      const triggerId = /^\/l\/([^/]+)$/.exec(url.pathname)?.[1];
      if (triggerId) {
        // A "+" written straight into the query reads back as a space.
        const who = (url.searchParams.get('c') || '').trim().replace(/ /g, '+').toLowerCase();
        if (who !== recipient && who !== opts.contactId) return match;
        const m = opts.trackingId || '';
        url.searchParams.set('c', who);
        if (m) url.searchParams.set('m', m);
        url.searchParams.set('s', signLink('trigger', triggerId, who, m));
        return `${prefix}${quote}${encodeAttr(url.toString())}${quote}`;
      }
      if (!isRecipientLink(url)) return match;
      if ((url.searchParams.get('email') || '').trim().toLowerCase() !== recipient) return match;

      // Preference links only need the signature; unsubscribe links also say which email was used.
      if (isUnsubscribeLink(url) && opts.trackingId) url.searchParams.set('m', opts.trackingId);
      url.searchParams.set('s', signLink('unsubscribe', recipient));
      return `${prefix}${quote}${encodeAttr(url.toString())}${quote}`;
    });
  } catch (error) {
    console.error('Unsubscribe link signing failed; sending the email with unsigned links:', error);
    return html;
  }
}
