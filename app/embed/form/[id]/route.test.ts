import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', () => ({
  db: {
    form: { findUnique: vi.fn(), update: vi.fn(async () => ({})) },
    emailSetting: { findUnique: vi.fn() },
  },
}));

import { db } from '@/lib/db';
import { GET } from './route';

const script = async () => {
  const res = await GET(new NextRequest('http://localhost/embed/form/f1'), { params: Promise.resolve({ id: 'f1' }) });
  const code = await res.text();
  new Function(code); // the generated script must still parse
  return code;
};

describe('embed form script', () => {
  beforeEach(() => {
    (db.form.findUnique as any).mockResolvedValue({ id: 'f1', title: 'T', status: 'ACTIVE', type: 'INLINE' });
  });

  it('has the hidden honeypot and no Turnstile key when none is saved', async () => {
    (db.emailSetting.findUnique as any).mockResolvedValue(null);
    const code = await script();
    expect(code).toContain('name="website" tabindex="-1" autocomplete="off"');
    expect(code).toContain('aria-hidden="true"');
    expect(code).toContain('var siteKey = "";');
  });

  it('tells the visitor when the check script cannot load', async () => {
    (db.emailSetting.findUnique as any).mockResolvedValue({ turnstileSiteKey: '0x4AAA', turnstileSecret: 'x' });
    const code = await script();
    expect(code).toContain('addEventListener("error", checkFailed)');
    expect(code).toContain('The security check could not load.');
  });

  it('carries the site key, never the secret, when both are saved', async () => {
    (db.emailSetting.findUnique as any).mockResolvedValue({ turnstileSiteKey: '0x4AAA', turnstileSecret: 'enc:v1:hidden' });
    const code = await script();
    expect(code).toContain('var siteKey = "0x4AAA";');
    expect(code).not.toContain('enc:v1:hidden');
  });

  describe('form fields written by an editor', () => {
    const PAYLOADS = {
      title: '${sinks.templateExec=1337}`</script><img src=x onerror=alert(1)>\\',
      description: '<img src=x onerror=alert(2)>\u2028"',
      buttonText: '</span><img src=x onerror=alert(3)>',
      successMessage: '\\";alert(4);//',
      redirectUrl: '";sinks.redirExec=3337;//',
      type: 'INLINE";alert(5);//',
    };
    // The one line that carries the form's own text, as JSON.
    const configOf = (code: string) => {
      const line = code.split('\n').find((l) => l.trim().startsWith('var cfg = '))!;
      return { line, cfg: JSON.parse(line.trim().slice('var cfg = '.length, -1)) };
    };

    it('reach the script only as JSON data, never as code or markup', async () => {
      (db.emailSetting.findUnique as any).mockResolvedValue(null);
      (db.form.findUnique as any).mockResolvedValue({ id: 'f1', status: 'ACTIVE', ...PAYLOADS });
      const code = await script();
      const { line, cfg } = configOf(code);
      expect(cfg.title).toBe(PAYLOADS.title);
      expect(cfg.description).toBe(PAYLOADS.description);
      expect(cfg.buttonText).toBe(PAYLOADS.buttonText);
      expect(cfg.successMessage).toBe(PAYLOADS.successMessage);
      // An unknown type falls back to INLINE; a redirect that is not a web address is dropped.
      expect(cfg.type).toBe('INLINE');
      expect(cfg.redirectUrl).toBe('');
      // Nothing that could close the script tag or start markup survives, even inside the JSON.
      expect(line).not.toMatch(/[<>\u2028\u2029]/);
      const rest = code.replace(line, '');
      for (const bit of ['sinks', 'onerror', 'alert(', '<img']) expect(rest).not.toContain(bit);
    });

    it('are set as text, not HTML', async () => {
      (db.emailSetting.findUnique as any).mockResolvedValue(null);
      const code = await script();
      expect(code).toContain('.textContent = cfg.title');
      expect(code).toContain('.textContent = cfg.buttonText');
      expect(code).not.toMatch(/innerHTML\s*=\s*[^;]*cfg\./);
    });

    it('keep only an http or https redirect, and check it again before leaving the page', async () => {
      (db.emailSetting.findUnique as any).mockResolvedValue(null);
      for (const [url, kept] of [
        ['javascript:alert(1)', ''],
        [' JavaScript:alert(1)', ''],
        ['data:text/html,<b>x</b>', ''],
        ['https://example.com/thanks?a=1', 'https://example.com/thanks?a=1'],
        ['http://example.com', 'http://example.com'],
      ]) {
        (db.form.findUnique as any).mockResolvedValue({ id: 'f1', title: 'T', status: 'ACTIVE', type: 'INLINE', redirectUrl: url });
        expect(configOf(await script()).cfg.redirectUrl, url).toBe(kept);
      }
      const code = await script();
      expect(code).toMatch(/\/\^https\?:\\\/\\\/\/i\.test\(data\.redirectUrl\)/);
    });
  });

  it('renders the payloads as plain text in a real page, running none of them', async () => {
    // @ts-expect-error jsdom ships without type declarations
    const { JSDOM } = await import('jsdom');
    (db.emailSetting.findUnique as any).mockResolvedValue(null);
    const payload = {
      title: '${window.hit=1}<img src=x onerror="window.hit=2">',
      description: '<b onmouseover="window.hit=3">bold</b>',
      buttonText: '</span><script>window.hit=4</script>',
    };
    (db.form.findUnique as any).mockResolvedValue({ id: 'f1', status: 'ACTIVE', type: 'INLINE', ...payload });
    const code = await script();
    const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
    dom.window.eval(code);
    const doc = dom.window.document;
    expect((dom.window as any).hit).toBeUndefined();
    expect(doc.querySelector('.lw-title')!.textContent).toBe(payload.title);
    expect(doc.querySelector('.lw-desc')!.textContent).toBe(payload.description);
    expect(doc.querySelector('.lw-submit-text')!.textContent).toBe(payload.buttonText);
    expect(doc.querySelectorAll('img, b, script').length).toBe(0);
  });
});

