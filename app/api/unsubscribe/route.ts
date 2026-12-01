import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';
import { normalizeEmail } from '@/lib/contacts/unsubscribe-feedback';
import { createUnsubscribeFeedbackToken } from '@/lib/contacts/unsubscribe-token';
import { unsubscribeAddress } from '@/lib/contacts/unsubscribe';
import { verifyLink } from '@/lib/email/links';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';

/**
 * GET: the link in every email footer. Unsubscribes the address when verified with a signature,
 * then sends the visitor to the /unsubscribe page, which confirms it and asks why.
 *
 * Links must carry a signature proving they were sent to this address to prevent CSRF,
 * arbitrary email enumeration, or automated mail scanner unsubscribes.
 */
async function handleGET(req: NextRequest) {
  const limit = await rateLimit(LIMITS.unsubscribe, clientAddress(req.headers));
  if (!limit.allowed) {
    return new NextResponse('Too many requests. Please try again shortly.', {
      status: 429,
      headers: { 'Retry-After': String(limit.retryAfterSeconds) },
    });
  }

  const { searchParams } = new URL(req.url);
  const email = normalizeEmail(searchParams.get('email'));
  const page = new URL('/unsubscribe', req.url);
  if (email) page.searchParams.set('email', email);

  if (email) {
    try {
      const signed = verifyLink(searchParams.get('s'), 'unsubscribe', email);
      if (!signed) {
        // Unverified/unsigned request: do not unsubscribe automatically to protect subscribers from CSRF.
        page.searchParams.set('unverified', 'true');
        return NextResponse.redirect(page, 303);
      }

      await unsubscribeAddress(email, { trackingId: searchParams.get('m') });

      const contact = await db.contact.findUnique({ where: { email }, select: { id: true } });
      if (contact) {
        page.searchParams.set('t', await createUnsubscribeFeedbackToken(contact.id));
        // Lets the page offer "resubscribe" and preferences to the same verified reader.
        page.searchParams.set('s', searchParams.get('s') as string);
      }
    } catch (e) {
      console.error('Error updating unsubscribe status:', e);
    }
  }

  return NextResponse.redirect(page, 303);
}

/**
 * POST: one-click unsubscribe (RFC 8058). Mail apps call this, without the reader
 * visiting anything, when they press the app's own Unsubscribe button. The address in
 * the List-Unsubscribe header is always signed, so unsigned calls are refused.
 */
async function handlePOST(req: NextRequest) {
  const limit = await rateLimit(LIMITS.unsubscribe, clientAddress(req.headers));
  if (!limit.allowed) {
    return NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const email = normalizeEmail(searchParams.get('email'));
  if (!email || !verifyLink(searchParams.get('s'), 'unsubscribe', email)) {
    return NextResponse.json({ success: false, error: 'Invalid unsubscribe link' }, { status: 400 });
  }
  await unsubscribeAddress(email, { trackingId: searchParams.get('m') });
  return NextResponse.json({ success: true });
}

export const GET = route.public(handleGET);
export const POST = route.public(handlePOST);
