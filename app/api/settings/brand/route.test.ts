import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NextRequest } from 'next/server';

const dir = mkdtempSync(join(tmpdir(), 'emailkit-brand-route-'));
process.env.UPLOADS_DIR = dir;

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
const session = vi.hoisted(() => ({ user: { id: 'u1', role: 'super_admin' } as any }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => (session.user ? { user: session.user } : null)) }));

import { clearBrandCache } from '@/lib/brand/brand';
import { DELETE, GET, PATCH, POST } from './route';
import { GET as PUBLIC_GET } from '../../brand/[asset]/route';

afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  clearBrandCache();
  session.user = { id: 'u1', role: 'super_admin' };
});

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function upload(kind: string, bytes: Uint8Array, name = 'logo.png') {
  const body = new FormData();
  body.set('kind', kind);
  body.set('file', new File([bytes as BlobPart], name, { type: 'image/png' }));
  return POST(new NextRequest('https://kit.x.co/api/settings/brand', { method: 'POST', body }), {} as any);
}

const publicGet = (asset: string, query = '') =>
  PUBLIC_GET(new NextRequest(`https://kit.x.co/api/brand/${asset}${query}`), { params: Promise.resolve({ asset }) } as any);

describe('brand settings API', () => {
  it('uploads a logo, serves it publicly with a long cache on its versioned address, then removes it', async () => {
    const res = await upload('logo', png);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.data.logoUrl).toMatch(/\/api\/brand\/logo\?v=[a-z0-9]+$/);
    const version = new URL(json.data.logoUrl).searchParams.get('v');

    const served = await publicGet('logo', `?v=${version}`);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(served.headers.get('cache-control')).toContain('immutable');
    expect(served.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(png);

    expect((await publicGet('logo')).headers.get('cache-control')).toBe('public, max-age=300');

    const patched = await (
      await PATCH(
        new NextRequest('https://kit.x.co/api/settings/brand', { method: 'PATCH', body: JSON.stringify({ logoWidth: 220, logoInEmails: false }) }),
        {} as any
      )
    ).json();
    expect(patched.data).toMatchObject({ logoWidth: 220, logoInEmails: false });

    const removed = await (await DELETE(new NextRequest('https://kit.x.co/api/settings/brand?kind=logo', { method: 'DELETE' }), {} as any)).json();
    expect(removed.data.logoUrl).toBeNull();
    clearBrandCache();
    expect((await publicGet('logo')).status).toBe(404);
  });

  it('refuses a file that is not an allowed image', async () => {
    const res = await upload('logo', new TextEncoder().encode('<svg onload="x"/>'), 'logo.svg');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('The logo must be a PNG, JPG, GIF image.');
  });

  it('falls back to the built-in favicon and serves an uploaded one', async () => {
    const fallback = await publicGet('favicon');
    expect(fallback.status).toBe(307);
    expect(fallback.headers.get('location')).toBe('https://kit.x.co/favicon.png');

    await upload('favicon', png, 'icon.png');
    clearBrandCache();
    expect((await publicGet('favicon')).status).toBe(200);
  });

  it('is closed to people who are not signed in or cannot manage settings', async () => {
    session.user = null;
    expect((await GET(new NextRequest('https://kit.x.co/api/settings/brand'), {} as any)).status).toBe(401);
    session.user = { id: 'u2', role: 'editor' };
    expect((await GET(new NextRequest('https://kit.x.co/api/settings/brand'), {} as any)).status).toBe(200);
    expect((await upload('logo', png)).status).toBe(403);
    expect((await publicGet('../secret')).status).toBe(404);
  });
});
