/**
 * Plain-text version of an email, sent alongside the HTML as a multipart/alternative part.
 * Spam filters score HTML-only mail worse, and some readers only show text.
 * Links keep their address in brackets so they still work, unsubscribe link included.
 */

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  zwnj: '',
  zwj: '',
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === '#') {
      const code = entity[1] === 'x' || entity[1] === 'X' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
      // Invisible characters used to pad email preheaders.
      if (code === 0x200c || code === 0x200b || code === 0x034f || code === 0xfeff || code === 0xad) return '';
      return String.fromCodePoint(code);
    }
    const named = NAMED_ENTITIES[entity.toLowerCase()];
    return named === undefined ? match : named;
  });
}

function stripTags(value: string): string {
  return value.replace(/<[^>]*>/g, '');
}

/** "Label (https://…)", or just the address when the label is the address or empty. */
function linkText(href: string, inner: string): string {
  const label = decodeEntities(stripTags(inner)).replace(/\s+/g, ' ').trim();
  const url = decodeEntities(href).trim();
  if (!url || /^(#|javascript:)/i.test(url)) return label;
  const shownUrl = url.replace(/^mailto:/i, '');
  if (!label || label === shownUrl || label === url) return shownUrl;
  return `${label} (${shownUrl})`;
}

export function htmlToText(html: string): string {
  let text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(head|style|script|title|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    // Elements hidden with display:none, such as preheaders, are not part of the readable message.
    .replace(/<(div|span|p|td)\b[^>]*style\s*=\s*["'][^"']*display\s*:\s*none[^"']*["'][^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a\s*>/gi, (_m, _q, href: string, inner: string) =>
      linkText(href, inner)
    )
    .replace(/<img\b[^>]*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\b[^>]*>/gi, '\n\n---\n\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|h[1-6]|table|tr|ul|ol|blockquote|section|article|header|footer|center)\s*>/gi, '\n\n')
    .replace(/<(p|div|h[1-6]|table|tr|ul|ol|blockquote|section|article|header|footer|center)\b[^>]*>/gi, '\n\n')
    .replace(/<\/t[dh]\s*>/gi, ' ');

  text = decodeEntities(stripTags(text));

  return text
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
