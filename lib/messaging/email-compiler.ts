/**
 * Email Compiler: Converts plain/formatted Markdown-like text into responsive,
 * cross-client compatible HTML for campaigns, sequences, and automations.
 */

function formatInline(text: string): string {
  if (!text) return '';
  return text
    // Links: [text](url)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s\)]+)\)/g, '<a href="$2" style="color: #4f46e5; font-weight: 600; text-decoration: underline;">$1</a>')
    // Bold: **text** or __text__
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.*?)__/g, '<strong>$1</strong>')
    // Italic: *text* or _text_
    .replace(/(?<!\*)\*(?!\*)(.*?)(?<!\*)\*(?!\*)/g, '<em>$1</em>')
    .replace(/(?<!_)_(?!_)(.*?)(?<!_)_(?!_)/g, '<em>$1</em>')
    // Strikethrough: ~~text~~
    .replace(/~~(.*?)~~/g, '<del style="color: #94a3b8;">$1</del>');
}

export function textToHtml(text: string): string {
  if (!text || !text.trim()) return '';

  const blocks = text.split(/\n\s*\n/);

  const htmlBlocks = blocks
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return '';

      // 1. Divider: --- or ***
      if (/^(\-\-\-|\*\*\*|___)$/.test(trimmed)) {
        return `<hr style="border: none; border-top: 1px solid #e2e8f0; margin: 28px 0;" />`;
      }

      // 2. Heading 1: # Title
      if (/^#\s+/.test(trimmed)) {
        const content = formatInline(trimmed.replace(/^#\s+/, '').trim());
        return `<h1 style="font-size: 24px; font-weight: 800; color: #0f172a; margin: 24px 0 10px; line-height: 1.3; letter-spacing: -0.5px;">${content}</h1>`;
      }

      // 3. Heading 2: ## Title
      if (/^##\s+/.test(trimmed)) {
        const content = formatInline(trimmed.replace(/^##\s+/, '').trim());
        return `<h2 style="font-size: 20px; font-weight: 700; color: #1e293b; margin: 20px 0 8px; line-height: 1.3;">${content}</h2>`;
      }

      // 4. Heading 3: ### Title
      if (/^###\s+/.test(trimmed)) {
        const content = formatInline(trimmed.replace(/^###\s+/, '').trim());
        return `<h3 style="font-size: 16px; font-weight: 700; color: #334155; margin: 16px 0 6px; line-height: 1.3;">${content}</h3>`;
      }

      // 5. Quote: > text
      if (/^>\s+/.test(trimmed)) {
        const content = trimmed
          .split('\n')
          .map((line) => formatInline(line.replace(/^>\s*/, '').trim()))
          .join('<br/>');
        return `<blockquote style="margin: 20px 0; padding: 14px 20px; border-left: 4px solid #8BE600; background: #f8fafc; font-style: italic; color: #475569; border-radius: 0 8px 8px 0; font-size: 15px; line-height: 1.6;">${content}</blockquote>`;
      }

      // 6. Callout Box: [box: Title | Content] or [box: Content]
      const boxMatch = trimmed.match(/^\[box:\s*(?:([^|]+)\|)?\s*([\s\S]+?)\]$/);
      if (boxMatch) {
        const title = boxMatch[1]?.trim();
        const body = formatInline(boxMatch[2]?.trim() || '');
        return `<div style="background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #8BE600; border-radius: 8px; padding: 18px 20px; margin: 24px 0;">
          ${title ? `<h4 style="margin: 0 0 6px; font-size: 15px; font-weight: 700; color: #0f172a;">${title}</h4>` : ''}
          <p style="margin: 0; font-size: 14px; color: #475569; line-height: 1.6;">${body}</p>
        </div>`;
      }

      // 7. CTA Button: [button: Label | url]
      const btnMatch = trimmed.match(/^\[button:\s*([^|]+)\|\s*([^\]]+)\]$/);
      if (btnMatch) {
        const label = btnMatch[1].trim();
        const url = btnMatch[2].trim();
        return `<div style="text-align: center; margin: 28px 0;">
          <a href="${url}" style="background: #8BE600; color: #0B0B0B; font-weight: 700; font-size: 14px; text-decoration: none; padding: 12px 28px; border-radius: 8px; display: inline-block; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">${label}</a>
        </div>`;
      }

      // 8. Image: [image: url | alt] or ![alt](url)
      const imgMatch = trimmed.match(/^\[image:\s*([^|]+)(?:\|\s*([^\]]*))?\]$/);
      if (imgMatch) {
        const url = imgMatch[1].trim();
        const alt = imgMatch[2]?.trim() || 'Email Image';
        return `<div style="text-align: center; margin: 24px 0;">
          <img src="${url}" alt="${alt}" style="max-width: 100%; border-radius: 8px; border: 1px solid #e2e8f0; display: inline-block;" />
        </div>`;
      }

      // 9. Bulleted List
      const lines = trimmed.split('\n');
      const isBulletList = lines.every((line) =>
        /^[\s•\-\*]/.test(line.trim())
      );
      if (isBulletList) {
        const listItems = lines
          .map((l) => `<li style="margin-bottom: 6px;">${formatInline(l.replace(/^[\s•\-\*]+/, '').trim())}</li>`)
          .join('');
        return `<ul style="margin: 0 0 16px 20px; padding: 0; line-height: 1.6; font-size: 15px; color: #334155;">${listItems}</ul>`;
      }

      // 10. Numbered List
      const isNumberedList = lines.every((line) =>
        /^\s*\d+[\.\)]\s+/.test(line.trim())
      );
      if (isNumberedList) {
        const listItems = lines
          .map((l) => `<li style="margin-bottom: 6px;">${formatInline(l.replace(/^\s*\d+[\.\)]\s+/, '').trim())}</li>`)
          .join('');
        return `<ol style="margin: 0 0 16px 20px; padding: 0; line-height: 1.6; font-size: 15px; color: #334155;">${listItems}</ol>`;
      }

      // 11. Normal Paragraph
      const formattedLines = lines.map((l) => formatInline(l.trim())).join('<br/>');
      return `<p style="margin: 0 0 16px; line-height: 1.6; font-size: 15px; color: #334155;">${formattedLines}</p>`;
    })
    .filter(Boolean)
    .join('\n');

  return `<div style="max-width: 600px; margin: 0 auto; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #ffffff; padding: 32px 24px; color: #334155;">
${htmlBlocks}
  <div style="margin-top: 36px; padding-top: 20px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #94a3b8; text-align: center;">
    <p style="margin: 0 0 6px;">You are receiving this email because you subscribed to our list.</p>
    <a href="{{unsubscribeUrl}}" style="color: #64748b; text-decoration: underline;">Unsubscribe</a> • <a href="{{preferencesUrl}}" style="color: #64748b; text-decoration: underline;">Preferences</a>
  </div>
</div>`;
}

export function htmlToPlainText(html: string): string {
  if (!html || !html.trim()) return '';

  if (typeof window !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // 1. Remove scripts and styles
    doc.querySelectorAll('script, style').forEach((el) => el.remove());

    // 2. Remove the auto-injected boilerplate footer (Unsubscribe / Preferences block)
    const allDivs = doc.querySelectorAll('div');
    allDivs.forEach((div) => {
      const text = div.textContent || '';
      if (
        (text.includes('You are receiving this email') && text.includes('Unsubscribe')) ||
        (text.includes('unsubscribeUrl') && text.includes('Preferences'))
      ) {
        div.remove();
      }
    });

    // 3. Recursive converter preserving structure
    const convertNode = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent || '';
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return '';
      }

      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();

      // Check for CTA Button
      if (tag === 'div' && el.style.textAlign === 'center') {
        const link = el.querySelector('a');
        if (link && (link.style.backgroundColor || link.textContent?.includes('→'))) {
          const label = link.textContent?.trim() || 'Button';
          const href = link.getAttribute('href') || 'https://emailkit.online';
          return `\n\n[button: ${label} | ${href}]\n\n`;
        }
      }

      // Check for Callout Box
      if (tag === 'div' && (el.style.borderLeft || el.style.background)) {
        const titleEl = el.querySelector('h4');
        const pEl = el.querySelector('p');
        if (titleEl || pEl) {
          const title = titleEl?.textContent?.trim() || '';
          const body = pEl?.textContent?.trim() || el.textContent?.trim() || '';
          return title ? `\n\n[box: ${title} | ${body}]\n\n` : `\n\n[box: ${body}]\n\n`;
        }
      }

      // Check for Image
      if (tag === 'img') {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || 'Email Image';
        return `\n\n[image: ${src} | ${alt}]\n\n`;
      }

      // Process children
      const childrenText = Array.from(el.childNodes).map(convertNode).join('');

      switch (tag) {
        case 'h1':
          return `\n\n# ${childrenText.trim()}\n\n`;
        case 'h2':
          return `\n\n## ${childrenText.trim()}\n\n`;
        case 'h3':
          return `\n\n### ${childrenText.trim()}\n\n`;
        case 'hr':
          return `\n\n---\n\n`;
        case 'blockquote': {
          const cleanQuote = childrenText.trim().replace(/^["“]/, '').replace(/["”]$/, '');
          return `\n\n> "${cleanQuote}"\n\n`;
        }
        case 'ul': {
          const items = Array.from(el.children)
            .filter((c) => c.tagName.toLowerCase() === 'li')
            .map((li) => `• ${li.textContent?.trim()}`)
            .join('\n');
          return `\n\n${items}\n\n`;
        }
        case 'ol': {
          const items = Array.from(el.children)
            .filter((c) => c.tagName.toLowerCase() === 'li')
            .map((li, idx) => `${idx + 1}. ${li.textContent?.trim()}`)
            .join('\n');
          return `\n\n${items}\n\n`;
        }
        case 'p':
          return `\n\n${childrenText.trim()}\n\n`;
        case 'br':
          return '\n';
        case 'strong':
        case 'b':
          return `**${childrenText.trim()}**`;
        case 'em':
        case 'i':
          return `*${childrenText.trim()}*`;
        case 'u':
          return `<u>${childrenText.trim()}</u>`;
        case 'del':
        case 's':
          return `~~${childrenText.trim()}~~`;
        default:
          return childrenText;
      }
    };

    const container = doc.body.firstElementChild || doc.body;
    let result = convertNode(container);

    // Clean multiple consecutive newlines down to double newlines
    result = result.replace(/\n{3,}/g, '\n\n').trim();
    return result;
  }

  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
