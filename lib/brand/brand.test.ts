import { describe, expect, it, vi } from 'vitest';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));

import {
  brandAssetUrl,
  clampLogoWidth,
  emailHeaderLogo,
  EMPTY_BRAND,
  getBrand,
  parseBrand,
  readBrandAsset,
  removeBrandAsset,
  saveBrandAsset,
  updateBrandOptions,
} from './brand';
import type { FileStore, StoredFile } from './storage';

function memoryStore(): FileStore & { files: Map<string, StoredFile> } {
  const files = new Map<string, StoredFile>();
  return {
    files,
    async get(key) {
      return files.get(key) ?? null;
    },
    async put(key, bytes, contentType) {
      files.set(key, { bytes, contentType });
    },
    async delete(key) {
      files.delete(key);
    },
  };
}

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

describe('parseBrand', () => {
  it('falls back to defaults for missing or broken values', () => {
    expect(parseBrand(null)).toEqual(EMPTY_BRAND);
    expect(parseBrand({ logo: { type: 'image/png' }, logoInEmails: 'no', logoWidth: 9999 })).toEqual({
      logo: null,
      favicon: null,
      logoInEmails: true,
      logoWidth: 400,
    });
    expect(parseBrand({ logoInEmails: false, logoWidth: 200 })).toMatchObject({ logoInEmails: false, logoWidth: 200 });
  });

  it('clamps the logo width', () => {
    expect(clampLogoWidth('abc')).toBe(160);
    expect(clampLogoWidth(10)).toBe(60);
    expect(clampLogoWidth(212.4)).toBe(212);
  });
});

describe('brand addresses', () => {
  const brand = { ...EMPTY_BRAND, logo: { type: 'image/png' as const, version: 'v1' } };

  it('builds versioned public addresses', () => {
    expect(brandAssetUrl('https://kit.x.co/', 'logo', brand)).toBe('https://kit.x.co/api/brand/logo?v=v1');
    expect(brandAssetUrl('https://kit.x.co', 'favicon', brand)).toBeNull();
  });

  it('gives the email header only when there is a logo and it is switched on', () => {
    expect(emailHeaderLogo('https://kit.x.co', brand, 'Acme')).toEqual({
      src: 'https://kit.x.co/api/brand/logo?v=v1',
      alt: 'Acme',
      width: 160,
    });
    expect(emailHeaderLogo('https://kit.x.co', { ...brand, logoInEmails: false }, 'Acme')).toBeUndefined();
    expect(emailHeaderLogo('https://kit.x.co', EMPTY_BRAND, 'Acme')).toBeUndefined();
  });
});

describe('saving brand assets', () => {
  it('stores the file, records its type and a new version, and removes it again', async () => {
    const store = memoryStore();
    const saved = await saveBrandAsset('logo', png, 'image/png', store);
    expect(saved.logo).toMatchObject({ type: 'image/png' });
    expect(await readBrandAsset('logo', store)).toEqual({ bytes: png, contentType: 'image/png' });
    expect((await getBrand({ store })).logo?.version).toBe(saved.logo?.version);

    const options = await updateBrandOptions({ logoInEmails: false, logoWidth: 250, other: 1 } as any, store);
    expect(options).toMatchObject({ logoInEmails: false, logoWidth: 250, logo: saved.logo });

    const removed = await removeBrandAsset('logo', store);
    expect(removed.logo).toBeNull();
    expect(removed.logoWidth).toBe(250);
    expect(await readBrandAsset('logo', store)).toBeNull();
  });

  it('reads defaults when the settings file is unreadable', async () => {
    const store = memoryStore();
    await store.put('brand/brand.json', new TextEncoder().encode('{not json'), 'application/json');
    expect(await getBrand({ store })).toEqual(EMPTY_BRAND);
  });
});
