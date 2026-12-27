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
});
