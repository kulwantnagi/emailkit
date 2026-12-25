import { NextRequest, NextResponse } from 'next/server';
import { recordOpen } from '@/lib/email/outbound';
import { route } from '@/lib/http/route';

// 1x1 transparent GIF buffer
const TRANSPARENT_GIF_BUFFER = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: trackingId } = await params;
    if (trackingId) {
      await recordOpen(trackingId, { userAgent: req.headers.get('user-agent') });
    }
  } catch (error) {
    // Non-blocking: log tracking error quietly
    console.error('Open tracking error:', error);
  }

  // Always return the 1x1 GIF with no-cache headers
  return new NextResponse(TRANSPARENT_GIF_BUFFER, {
    status: 200,
    headers: {
      'Content-Type': 'image/gif',
      'Content-Length': String(TRANSPARENT_GIF_BUFFER.length),
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}

export const GET = route.public(handleGET);
