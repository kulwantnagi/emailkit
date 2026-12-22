import { fileStore, type FileStore } from '@/lib/brand/storage';
import type { BrandAssetKind, ImageType } from '@/lib/brand/image';

/**
 * The installation's logo and favicon, and whether the logo heads every email.
 * Kept next to the files themselves (brand/brand.json) rather than in the database, so the
 * feature needs no migration on either Cloudflare D1 or SQLite.
 */

export interface BrandAsset {
  type: ImageType;
  /** Changes on every upload, so image addresses change and caches never show an old one. */
  version: string;
}

export interface BrandSettings {
  logo: BrandAsset | null;
  favicon: BrandAsset | null;
  /** Show the logo at the top of every email. */
  logoInEmails: boolean;
  /** Width of the logo in emails, in pixels. */
  logoWidth: number;
}

export const LOGO_WIDTH = { min: 60, max: 400, default: 160 } as const;

export const EMPTY_BRAND: BrandSettings = { logo: null, favicon: null, logoInEmails: true, logoWidth: LOGO_WIDTH.default };

const SETTINGS_KEY = 'brand/brand.json';
const assetKey = (kind: BrandAssetKind) => `brand/${kind}`;

function asset(value: any): BrandAsset | null {
  return value && typeof value.type === 'string' && typeof value.version === 'string'
    ? { type: value.type as ImageType, version: value.version }
    : null;
}

export function clampLogoWidth(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return LOGO_WIDTH.default;
  return Math.min(LOGO_WIDTH.max, Math.max(LOGO_WIDTH.min, n));
}

/** Clean settings from stored JSON; anything missing or malformed falls back to defaults. */
export function parseBrand(raw: unknown): BrandSettings {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    logo: asset(data.logo),
    favicon: asset(data.favicon),
    logoInEmails: data.logoInEmails !== false,
    logoWidth: data.logoWidth === undefined ? LOGO_WIDTH.default : clampLogoWidth(data.logoWidth),
  };
}

/** Public address of an uploaded asset, or null when there is none. */
export function brandAssetUrl(baseUrl: string, kind: BrandAssetKind, brand: BrandSettings): string | null {
  const current = brand[kind];
  if (!current) return null;
  return `${baseUrl.replace(/\/$/, '')}/api/brand/${kind}?v=${encodeURIComponent(current.version)}`;
}

/** The logo to put at the top of emails, or undefined when there is none or it is switched off. */
export function emailHeaderLogo(
  baseUrl: string,
  brand: BrandSettings,
  alt: string
): { src: string; alt: string; width: number } | undefined {
  const src = brand.logoInEmails ? brandAssetUrl(baseUrl, 'logo', brand) : null;
  return src ? { src, alt, width: brand.logoWidth } : undefined;
}

// Read often (every email batch, every favicon request); cached briefly per server instance.
let cached: { at: number; value: BrandSettings } | null = null;
const CACHE_MS = 30_000;

async function readSettings(store: FileStore): Promise<BrandSettings> {
  const file = await store.get(SETTINGS_KEY);
  if (!file) return { ...EMPTY_BRAND };
  try {
    return parseBrand(JSON.parse(new TextDecoder().decode(file.bytes)));
  } catch {
    return { ...EMPTY_BRAND };
  }
}

async function writeSettings(store: FileStore, value: BrandSettings): Promise<BrandSettings> {
  await store.put(SETTINGS_KEY, new TextEncoder().encode(JSON.stringify(value)), 'application/json');
  cached = { at: Date.now(), value };
  return value;
}

/** Current brand settings. Never throws: without storage, there is simply no brand yet. */
export async function getBrand(options: { fresh?: boolean; store?: FileStore } = {}): Promise<BrandSettings> {
  if (!options.fresh && !options.store && cached && Date.now() - cached.at < CACHE_MS) return cached.value;
  try {
    const value = await readSettings(options.store ?? fileStore());
    if (!options.store) cached = { at: Date.now(), value };
    return value;
  } catch (error) {
    console.error('Could not read brand settings:', error);
    return { ...EMPTY_BRAND };
  }
}

export async function saveBrandAsset(
  kind: BrandAssetKind,
  bytes: Uint8Array,
  type: ImageType,
  store: FileStore = fileStore()
): Promise<BrandSettings> {
  await store.put(assetKey(kind), bytes, type);
  const current = await readSettings(store);
  const version = Date.now().toString(36);
  return writeSettings(store, { ...current, [kind]: { type, version } });
}

export async function removeBrandAsset(kind: BrandAssetKind, store: FileStore = fileStore()): Promise<BrandSettings> {
  const current = await readSettings(store);
  const next = await writeSettings(store, { ...current, [kind]: null });
  await store.delete(assetKey(kind));
  return next;
}

export async function updateBrandOptions(
  options: { logoInEmails?: unknown; logoWidth?: unknown },
  store: FileStore = fileStore()
): Promise<BrandSettings> {
  const current = await readSettings(store);
  return writeSettings(store, {
    ...current,
    ...(typeof options.logoInEmails === 'boolean' ? { logoInEmails: options.logoInEmails } : {}),
    ...(options.logoWidth !== undefined ? { logoWidth: clampLogoWidth(options.logoWidth) } : {}),
  });
}

export async function readBrandAsset(kind: BrandAssetKind, store: FileStore = fileStore()) {
  return store.get(assetKey(kind));
}

/** For tests. */
export function clearBrandCache(): void {
  cached = null;
}
