import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/email/outbound', () => ({ recordClick: vi.fn(async () => {}) }));

import { GET } from './route';
import { recordClick } from '@/lib/email/outbound';
import { signLink } from '@/lib/email/links';

const call = (query: string) =>
  GET(new NextRequest(`https://mail.test/api/track/click/log1?${query}`), { params: Promise.resolve({ id: 'log1' }) });

describe('GET /api/track/click/[id]', () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = 'test-secret-for-click-route';
    vi.mocked(recordClick).mockClear();
  });

  it('records the click and redirects to a destination signed for this email', async () => {
    const target = 'https://example.com/offer?a=1';
    const res = await call(`u=${encodeURIComponent(target)}&s=${signLink('click', 'log1', target)}`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(target);
    expect(recordClick).toHaveBeenCalledWith('log1', target, { userAgent: null });
  });

  it('passes the reader\'s user agent on, and a machine click still redirects', async () => {
    const target = 'https://example.com/offer';
    const res = await GET(
      new NextRequest(`https://mail.test/api/track/click/log1?u=${encodeURIComponent(target)}&s=${signLink('click', 'log1', target)}`, {
        headers: { 'user-agent': 'Mozilla/5.0 Microsoft Office Safelinks' },
      }),
      { params: Promise.resolve({ id: 'log1' }) }
    );
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(target);
    expect(recordClick).toHaveBeenCalledWith('log1', target, { userAgent: 'Mozilla/5.0 Microsoft Office Safelinks' });
  });

  it('refuses an unsigned, tampered or non-web destination without recording anything', async () => {
    const good = signLink('click', 'log1', 'https://example.com/offer');
    for (const query of [
      `u=${encodeURIComponent('https://example.com/offer')}`,
      `u=${encodeURIComponent('https://evil.example')}&s=${good}`,
      `u=${encodeURIComponent('javascript:alert(1)')}&s=${signLink('click', 'log1', 'javascript:alert(1)')}`,
    ]) {
      const res = await call(query);
      expect(res.status).toBe(400);
      expect(res.headers.get('location')).toBeNull();
    }
    expect(recordClick).not.toHaveBeenCalled();
  });

  it('still redirects when recording the click fails', async () => {
    vi.mocked(recordClick).mockRejectedValueOnce(new Error('db down'));
    const target = 'https://example.com/offer';
    const res = await call(`u=${encodeURIComponent(target)}&s=${signLink('click', 'log1', target)}`);
    expect(res.status).toBe(302);
  });
});
