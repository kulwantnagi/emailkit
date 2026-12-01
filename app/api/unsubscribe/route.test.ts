import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', () => ({
  db: {
    contact: { findUnique: vi.fn(async () => ({ id: 'c1' })) },
    rateLimit: {
      updateMany: vi.fn(async () => ({ count: 1 })),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async () => ({})),
    },
  },
}));
vi.mock('@/lib/contacts/unsubscribe', () => ({ unsubscribeAddress: vi.fn(async () => {}) }));

import { GET, POST } from './route';
import { unsubscribeAddress } from '@/lib/contacts/unsubscribe';
import { signLink } from '@/lib/email/links';

const ctx = { params: Promise.resolve({}) };
const url = (query: string) => `https://mail.test/api/unsubscribe?${query}`;

describe('/api/unsubscribe', () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = 'test-secret-for-unsubscribe-route';
    vi.mocked(unsubscribeAddress).mockClear();
  });

  it('GET with an unsigned link does not unsubscribe to prevent CSRF and redirects with unverified=true', async () => {
    const res = await GET(new NextRequest(url('email=Jo%40Example.com&m=log1')), ctx);
    const location = new URL(res.headers.get('location')!);
    expect(res.status).toBe(303);
    expect(location.pathname).toBe('/unsubscribe');
    expect(location.searchParams.get('email')).toBe('jo@example.com');
    expect(location.searchParams.get('unverified')).toBe('true');
    expect(location.searchParams.get('t')).toBeNull();
    expect(unsubscribeAddress).not.toHaveBeenCalled();
  });

  it('GET with a signed link opens the survey and credits the email it came from', async () => {
    const s = signLink('unsubscribe', 'jo@example.com');
    const res = await GET(new NextRequest(url(`email=jo%40example.com&m=log1&s=${s}`)), ctx);
    const location = new URL(res.headers.get('location')!);
    expect(location.searchParams.get('t')).toBeTruthy();
    expect(location.searchParams.get('s')).toBe(s);
    expect(unsubscribeAddress).toHaveBeenCalledWith('jo@example.com', { trackingId: 'log1' });
  });

  it('GET without an address changes nothing', async () => {
    const res = await GET(new NextRequest(url('email=nope')), ctx);
    expect(new URL(res.headers.get('location')!).search).toBe('');
    expect(unsubscribeAddress).not.toHaveBeenCalled();
  });

  it('POST (one-click) requires a valid signature', async () => {
    const bad = await POST(new NextRequest(url('email=jo%40example.com'), { method: 'POST' }), ctx);
    expect(bad.status).toBe(400);
    const wrong = await POST(
      new NextRequest(url(`email=other%40example.com&s=${signLink('unsubscribe', 'jo@example.com')}`), { method: 'POST' }),
      ctx
    );
    expect(wrong.status).toBe(400);
    expect(unsubscribeAddress).not.toHaveBeenCalled();

    const ok = await POST(
      new NextRequest(url(`email=jo%40example.com&m=log1&s=${signLink('unsubscribe', 'jo@example.com')}`), { method: 'POST' }),
      ctx
    );
    expect(ok.status).toBe(200);
    expect(unsubscribeAddress).toHaveBeenCalledWith('jo@example.com', { trackingId: 'log1' });
  });
});
