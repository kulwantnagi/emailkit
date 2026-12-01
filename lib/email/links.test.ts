import { beforeAll, describe, expect, it } from 'vitest';
import { signLink, signUnsubscribeLinks, trackLinks, verifyLink } from './links';
import { renderForRecipient } from './render';

beforeAll(() => {
  process.env.AUTH_SECRET = 'test-secret-for-links';
});

const opts = { baseUrl: 'https://mail.test', trackingId: 'log1' };

function hrefs(html: string): string[] {
  return [...html.matchAll(/href=(["'])(.*?)\1/g)].map((m) => m[2].replace(/&amp;/g, '&'));
}

describe('link signatures', () => {
  it('verify only for the same purpose and parts', () => {
    const sig = signLink('click', 'log1', 'https://example.com');
    expect(verifyLink(sig, 'click', 'log1', 'https://example.com')).toBe(true);
    expect(verifyLink(sig, 'click', 'log1', 'https://evil.example')).toBe(false);
    expect(verifyLink(sig, 'click', 'log2', 'https://example.com')).toBe(false);
    expect(verifyLink(sig, 'unsubscribe', 'log1', 'https://example.com')).toBe(false);
    expect(verifyLink(null, 'click', 'log1', 'https://example.com')).toBe(false);
    expect(verifyLink('', 'click', 'log1', 'https://example.com')).toBe(false);
  });
});

describe('trackLinks', () => {
  it('routes web links through the click tracker with a valid signature', () => {
    const out = trackLinks('<a class="b" href="https://example.com/a?x=1&amp;y=2">Go</a>', opts);
    const url = new URL(hrefs(out)[0]);
    expect(url.origin + url.pathname).toBe('https://mail.test/api/track/click/log1');
    expect(url.searchParams.get('u')).toBe('https://example.com/a?x=1&y=2');
    expect(verifyLink(url.searchParams.get('s'), 'click', 'log1', 'https://example.com/a?x=1&y=2')).toBe(true);
    expect(out).toContain('class="b"');
    expect(out).toContain('>Go</a>');
  });

  it('leaves mailto, tel, anchors, link triggers, unsubscribe links and merge-field links alone', () => {
    const html =
      '<a href="mailto:a@b.co">m</a><a href="tel:+1">t</a><a href="#top">a</a>' +
      '<a href="https://mail.test/l/abc?c=1">trigger</a><a href="{{customUrl}}">x</a>' +
      '<a href="https://example.com/?e={{email}}">personal</a><a href="{{unsubscribeUrl}}">leave</a>' +
      '<a href="https://mail.test/api/unsubscribe?email=a%40b.co">leave</a>' +
      "<a href='https://mail.test/api/track/click/x?u=1'>already</a>";
    expect(trackLinks(html, opts)).toBe(html);
  });

  it('returns the template untouched when signing is impossible', () => {
    const saved = process.env.AUTH_SECRET;
    delete process.env.AUTH_SECRET;
    const html = '<a href="https://example.com">Go</a>';
    expect(trackLinks(html, opts)).toBe(html);
    process.env.AUTH_SECRET = saved;
  });
});

describe('signUnsubscribeLinks', () => {
  const mine = { baseUrl: 'https://mail.test', recipientEmail: 'Jo@Example.com' };

  it("signs the recipient's own unsubscribe link", () => {
    const out = signUnsubscribeLinks('<a href="https://mail.test/api/unsubscribe?email=jo%40example.com">Leave</a>', mine);
    const url = new URL(hrefs(out)[0]);
    expect(url.pathname).toBe('/api/unsubscribe');
    expect(verifyLink(url.searchParams.get('s'), 'unsubscribe', 'jo@example.com')).toBe(true);
  });

  it("never signs a link for another address or another site", () => {
    const html =
      '<a href="https://mail.test/api/unsubscribe?email=victim%40example.com">x</a>' +
      '<a href="https://evil.example/api/unsubscribe?email=jo%40example.com">y</a>' +
      '<a href="https://example.com/page">z</a>';
    expect(signUnsubscribeLinks(html, mine)).toBe(html);
  });
});

describe('subscriber-supplied values', () => {
  it('cannot add links to an email, so they are never tracked or signed', () => {
    const recipient = {
      email: 'jo@example.com',
      firstName: '<a href="https://evil.example">win</a>',
      customFields: { city: '<a href="https://mail.test/api/unsubscribe?email=victim%40example.com">x</a>' },
    };
    const template = trackLinks('<p>Hi {{firstName}} from {{city}}</p><a href="https://example.com">Real</a>', opts);
    const rendered = renderForRecipient({ subject: 'Hi {{firstName}}', html: template }, recipient, {
      ...opts,
      trackOpens: false,
    });
    const html = signUnsubscribeLinks(rendered.html, { baseUrl: 'https://mail.test', recipientEmail: recipient.email });

    expect(html).toContain('&lt;a href=&quot;https://evil.example&quot;&gt;win&lt;/a&gt;');
    expect(html).not.toContain('evil.example">');
    expect(html).not.toContain(signLink('unsubscribe', 'victim@example.com'));
    // Only the author's link was rerouted.
    expect(html.match(/api\/track\/click/g)).toHaveLength(1);
    // Subjects are plain text and stay unescaped.
    expect(rendered.subject).toBe('Hi <a href="https://evil.example">win</a>');
  });
});
