import { NextRequest, NextResponse } from 'next/server';
import { recordClick } from '@/lib/email/outbound';
import { verifyLink } from '@/lib/email/links';
import { route } from '@/lib/http/route';

/**
 * Tracked link in an email: records the click, then sends the reader on to the real page.
 * Only destinations signed when the email was sent are followed, so this can't be
 * used to bounce people to arbitrary sites.
 */
async function handleGET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: trackingId } = await params;
  const { searchParams } = new URL(req.url);
  const target = searchParams.get('u') || '';

  if (!/^https?:\/\//i.test(target) || !verifyLink(searchParams.get('s'), 'click', trackingId, target)) {
    return new NextResponse('This link is not valid.', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  try {
    await recordClick(trackingId, target, { userAgent: req.headers.get('user-agent') });
  } catch (error) {
    // The reader still gets to the page; only the statistic is lost.
    console.error('Click tracking error:', error);
  }

  return NextResponse.redirect(target, {
    status: 302,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export const GET = route.public(handleGET);
