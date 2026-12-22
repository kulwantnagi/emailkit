/**
 * Checks on uploaded brand images. The type is read from the file's own bytes, never from
 * the name or the browser's claim. SVG is refused: Gmail and Outlook do not show it, and an
 * SVG served from this app's address could run script.
 */

export type BrandAssetKind = 'logo' | 'favicon';

export const BRAND_ASSET_KINDS: readonly BrandAssetKind[] = ['logo', 'favicon'];

export type ImageType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'image/x-icon';

const LIMITS: Record<BrandAssetKind, { maxBytes: number; types: ImageType[] }> = {
  // Email clients show PNG, JPEG and GIF everywhere; WebP is not safe in Outlook.
  logo: { maxBytes: 512 * 1024, types: ['image/png', 'image/jpeg', 'image/gif'] },
  favicon: { maxBytes: 256 * 1024, types: ['image/png', 'image/x-icon', 'image/gif', 'image/jpeg', 'image/webp'] },
};

export function isBrandAssetKind(value: unknown): value is BrandAssetKind {
  return value === 'logo' || value === 'favicon';
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((byte, i) => bytes[offset + i] === byte);
}

/** The image type the bytes really are, or null when they are not a supported image. */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  // ICO: reserved 0, type 1, at least one image.
  if (startsWith(bytes, [0x00, 0x00, 0x01, 0x00]) && bytes.length > 6 && (bytes[4] | (bytes[5] << 8)) > 0) return 'image/x-icon';
  return null;
}

const LABELS: Record<ImageType, string> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPG',
  'image/gif': 'GIF',
  'image/webp': 'WebP',
  'image/x-icon': 'ICO',
};

export function allowedTypesLabel(kind: BrandAssetKind): string {
  return LIMITS[kind].types.map((type) => LABELS[type]).join(', ');
}

export function maxBytes(kind: BrandAssetKind): number {
  return LIMITS[kind].maxBytes;
}

export type UploadCheck = { ok: true; type: ImageType } | { ok: false; error: string };

export function checkBrandUpload(kind: BrandAssetKind, bytes: Uint8Array): UploadCheck {
  const name = kind === 'logo' ? 'logo' : 'favicon';
  if (bytes.length === 0) return { ok: false, error: `Choose an image for the ${name}.` };
  const limit = LIMITS[kind];
  if (bytes.length > limit.maxBytes) {
    return { ok: false, error: `The ${name} must be ${Math.round(limit.maxBytes / 1024)} KB or smaller.` };
  }
  const type = sniffImageType(bytes);
  if (!type || !limit.types.includes(type)) {
    return { ok: false, error: `The ${name} must be a ${allowedTypesLabel(kind)} image.` };
  }
  return { ok: true, type };
}
