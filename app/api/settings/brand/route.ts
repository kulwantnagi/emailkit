import { NextRequest, NextResponse } from 'next/server';
import { HttpError, route } from '@/lib/http/route';
import { APP_URL } from '@/lib/config/app';
import {
  brandAssetUrl,
  getBrand,
  LOGO_WIDTH,
  removeBrandAsset,
  saveBrandAsset,
  updateBrandOptions,
  type BrandSettings,
} from '@/lib/brand/brand';
import { allowedTypesLabel, checkBrandUpload, isBrandAssetKind, maxBytes } from '@/lib/brand/image';
import { StorageUnavailableError } from '@/lib/brand/storage';

/**
 * The logo and favicon, managed from Settings.
 *   GET     current brand, with the public address of each image
 *   POST    multipart form: kind (logo | favicon) and file
 *   PATCH   JSON: logoInEmails, logoWidth
 *   DELETE  ?kind=logo | favicon
 */

function present(brand: BrandSettings) {
  return {
    success: true,
    data: {
      logoUrl: brandAssetUrl(APP_URL, 'logo', brand),
      faviconUrl: brandAssetUrl(APP_URL, 'favicon', brand),
      logoInEmails: brand.logoInEmails,
      logoWidth: brand.logoWidth,
    },
    limits: {
      logo: { types: allowedTypesLabel('logo'), maxKb: maxBytes('logo') / 1024 },
      favicon: { types: allowedTypesLabel('favicon'), maxKb: maxBytes('favicon') / 1024 },
      logoWidth: LOGO_WIDTH,
    },
  };
}

async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof StorageUnavailableError) throw new HttpError(503, error.message);
    throw error;
  }
}

async function handleGET() {
  return NextResponse.json(present(await getBrand({ fresh: true })));
}

async function handlePOST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, 'Send the image as a file upload.');
  }
  const kind = form.get('kind');
  if (!isBrandAssetKind(kind)) throw new HttpError(400, 'Say whether this is the logo or the favicon.');
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError(400, 'Choose an image to upload.');
  if (file.size > maxBytes(kind)) {
    throw new HttpError(413, `The ${kind} must be ${maxBytes(kind) / 1024} KB or smaller.`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkBrandUpload(kind, bytes);
  if (!check.ok) throw new HttpError(400, check.error);

  return NextResponse.json(present(await guard(() => saveBrandAsset(kind, bytes, check.type))));
}

async function handlePATCH(req: NextRequest) {
  const body = await req.json();
  return NextResponse.json(
    present(await guard(() => updateBrandOptions({ logoInEmails: body?.logoInEmails, logoWidth: body?.logoWidth })))
  );
}

async function handleDELETE(req: NextRequest) {
  const kind = new URL(req.url).searchParams.get('kind');
  if (!isBrandAssetKind(kind)) throw new HttpError(400, 'Say whether to remove the logo or the favicon.');
  return NextResponse.json(present(await guard(() => removeBrandAsset(kind))));
}

// Reading is open to every member, so editors' previews show the logo; changes need settings:manage.
export const GET = route('read', handleGET);
export const POST = route('settings:manage', handlePOST);
export const PATCH = route('settings:manage', handlePATCH);
export const DELETE = route('settings:manage', handleDELETE);
