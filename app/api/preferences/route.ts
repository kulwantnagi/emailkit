import { NextRequest, NextResponse } from 'next/server';
import { HttpError, route } from '@/lib/http/route';
import { verifyLink } from '@/lib/email/links';
import { normalizeEmail } from '@/lib/contacts/unsubscribe-feedback';
import { resubscribeAddress, unsubscribeAddress } from '@/lib/contacts/unsubscribe';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';

/**
 * Lets a reader change their own subscription from the preferences page.
 * The signature from their email proves which address they may change.
 */
async function handlePOST(req: NextRequest) {
  const limit = await rateLimit(LIMITS.preferences, clientAddress(req.headers));
  if (!limit.allowed) throw new HttpError(429, 'Too many attempts. Please wait a minute and try again.');

  const body = await req.json();
  const email = normalizeEmail(body?.email);
  if (!email || !verifyLink(body?.s, 'unsubscribe', email)) {
    throw new HttpError(403, 'This link has expired. Please use the link in one of our emails again.');
  }

  if (body.action === 'subscribe') {
    const ok = await resubscribeAddress(email);
    if (!ok) {
      throw new HttpError(409, 'We could not resubscribe this address. Emails to it may be bouncing, or it is already subscribed.');
    }
    return NextResponse.json({ success: true, status: 'SUBSCRIBED' });
  }
  if (body.action === 'unsubscribe') {
    await unsubscribeAddress(email);
    return NextResponse.json({ success: true, status: 'UNSUBSCRIBED' });
  }
  throw new HttpError(400, 'Unknown action.');
}

export const POST = route.public(handlePOST);
