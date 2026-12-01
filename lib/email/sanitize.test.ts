import { describe, expect, it } from 'vitest';
import { sanitizeEmailHtml } from './sanitize';

describe('sanitizeEmailHtml', () => {
  it('strips malicious <script> tags and javascript: links', () => {
    const malicious = `
      <div>
        <h1>Welcome</h1>
        <script>alert("XSS")</script>
        <a href="javascript:alert(1)">Click me</a>
        <img src="x" onerror="alert(2)" />
      </div>
    `;
    const clean = sanitizeEmailHtml(malicious);
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('alert');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('<h1>Welcome</h1>');
  });

  it('preserves valid email styling and layout markup', () => {
    const email = `
      <table width="100%" bgcolor="#f4f4f4" style="margin: 0 auto;">
        <tr>
          <td align="center" style="padding: 20px;">
            <p style="color: #333; font-size: 16px;">Hello <span style="font-weight: bold;">World</span></p>
            <a href="https://example.com" target="_blank" style="color: blue;">Read More</a>
          </td>
        </tr>
      </table>
    `;
    const clean = sanitizeEmailHtml(email);
    expect(clean).toContain('<table');
    expect(clean).toContain('bgcolor="#f4f4f4"');
    expect(clean).toContain('font-size:16px');
    expect(clean).toContain('href="https://example.com"');
  });

  it('handles empty or non-string input safely', () => {
    expect(sanitizeEmailHtml('')).toBe('');
    expect(sanitizeEmailHtml(null as any)).toBe('');
    expect(sanitizeEmailHtml(undefined as any)).toBe('');
  });
});
