import { describe, expect, it } from 'vitest';
import { checkBrandUpload, isBrandAssetKind, sniffImageType } from './image';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const gif = new TextEncoder().encode('GIF89a......');
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56]);
const ico = new Uint8Array([0, 0, 1, 0, 1, 0, 16, 16]);
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

describe('sniffImageType', () => {
  it('reads the type from the bytes', () => {
    expect(sniffImageType(png)).toBe('image/png');
    expect(sniffImageType(jpeg)).toBe('image/jpeg');
    expect(sniffImageType(gif)).toBe('image/gif');
    expect(sniffImageType(webp)).toBe('image/webp');
    expect(sniffImageType(ico)).toBe('image/x-icon');
    expect(sniffImageType(svg)).toBeNull();
    expect(sniffImageType(new Uint8Array([0, 0, 1, 0, 0, 0]))).toBeNull();
  });
});

describe('checkBrandUpload', () => {
  it('accepts email-safe logos and refuses the rest', () => {
    expect(checkBrandUpload('logo', png)).toEqual({ ok: true, type: 'image/png' });
    expect(checkBrandUpload('logo', jpeg)).toMatchObject({ ok: true });
    expect(checkBrandUpload('logo', webp)).toEqual({ ok: false, error: 'The logo must be a PNG, JPG, GIF image.' });
    expect(checkBrandUpload('logo', svg)).toMatchObject({ ok: false });
    expect(checkBrandUpload('logo', new Uint8Array())).toMatchObject({ ok: false, error: 'Choose an image for the logo.' });
  });

  it('accepts icon formats for the favicon', () => {
    expect(checkBrandUpload('favicon', ico)).toEqual({ ok: true, type: 'image/x-icon' });
    expect(checkBrandUpload('favicon', webp)).toMatchObject({ ok: true });
    expect(checkBrandUpload('favicon', svg)).toMatchObject({ ok: false });
  });

  it('refuses files over the size limit', () => {
    const big = new Uint8Array(512 * 1024 + 1);
    big.set(png);
    expect(checkBrandUpload('logo', big)).toEqual({ ok: false, error: 'The logo must be 512 KB or smaller.' });
    expect(checkBrandUpload('favicon', big)).toEqual({ ok: false, error: 'The favicon must be 256 KB or smaller.' });
  });

  it('knows its kinds', () => {
    expect(isBrandAssetKind('logo')).toBe(true);
    expect(isBrandAssetKind('../etc')).toBe(false);
  });
});
