import { NextRequest, NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { getBrand, readBrandAsset } from '@/lib/brand/brand';
import { isBrandAssetKind } from '@/lib/brand/image';

/**
 * Public brand images: the logo shown in emails and the site favicon.
 * An address with the current ?v= never changes, so it is cached for a year; without one
 * it is cached briefly. With no favicon uploaded, the built-in icon is used.
 */
async function handleGET(req: NextRequest, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  if (!isBrandAssetKind(asset)) return new NextResponse('Not found', { status: 404 });

  const brand = await getBrand();
  const current = brand[asset];
  const file = current ? await readBrandAsset(asset).catch(() => null) : null;

  if (!current || !file) {
    if (asset === 'favicon') {
      return NextResponse.redirect(new URL('/favicon.png', req.url), {
        status: 307,
        headers: { 'Cache-Control': 'public, max-age=300' },
      });
    }
    return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } });
  }

  const pinned = new URL(req.url).searchParams.get('v') === current.version;
  return new NextResponse(file.bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      'Content-Type': current.type,
      'Content-Length': String(file.bytes.byteLength),
      'Cache-Control': pinned ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    },
  });
}

export const GET = route.public(handleGET);
