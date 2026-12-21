import { describe, expect, it } from 'vitest';
import { htmlToText } from './plain-text';

describe('htmlToText', () => {
  it('keeps paragraphs, line breaks and headings readable', () => {
    expect(htmlToText('<h1>Hello&nbsp;Ana</h1><p>First line<br>second line</p><p>Bye &amp; thanks</p>')).toBe(
      'Hello Ana\n\nFirst line\nsecond line\n\nBye & thanks'
    );
  });

  it('writes links as label and address', () => {
    expect(htmlToText('<p>Read <a href="https://x.co/a?b=1&amp;c=2">the post</a> now</p>')).toBe(
      'Read the post (https://x.co/a?b=1&c=2) now'
    );
    expect(htmlToText('<a href="https://x.co">https://x.co</a>')).toBe('https://x.co');
    expect(htmlToText('<a href="mailto:hi@x.co">hi@x.co</a>')).toBe('hi@x.co');
    expect(htmlToText('<a href="#top">Top</a>')).toBe('Top');
  });

  it('drops head, styles, comments, images and hidden preheaders', () => {
    const html = `<html><head><title>T</title><style>p{color:red}</style></head><body>
      <!-- note --><div style="display:none;max-height:0">Preheader&#8204;&zwnj;</div>
      <img src="https://x.co/open.gif" width="1"><p>Body</p></body></html>`;
    expect(htmlToText(html)).toBe('Body');
  });

  it('turns lists and table cells into lines', () => {
    expect(htmlToText('<ul><li>One</li><li>Two</li></ul><table><tr><td>A</td><td>B</td></tr></table>')).toBe(
      '- One\n- Two\n\nA B'
    );
  });

  it('decodes numeric entities and ignores unknown ones', () => {
    expect(htmlToText('<p>&#8364;5 &#x2014; &bogus;</p>')).toBe('€5 — &bogus;');
  });

  it('keeps the unsubscribe link usable', () => {
    const footer = '<div><p>You subscribed.</p><a href="https://kit.x.co/api/unsubscribe?e=a&amp;s=1">Unsubscribe</a></div>';
    expect(htmlToText(footer)).toBe('You subscribed.\n\nUnsubscribe (https://kit.x.co/api/unsubscribe?e=a&s=1)');
  });
});
