import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { HttpError, route } from '@/lib/http/route';
import { parseUnsubscribeFeedback } from '@/lib/contacts/unsubscribe-feedback';
import { verifyUnsubscribeFeedbackToken } from '@/lib/contacts/unsubscribe-token';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';

/**
 * Saves the answers from the unsubscribe page. One row per contact; answering again replaces it.
 * The contact comes from the signed token issued by /api/unsubscribe, never from the request body.
 */
async function handlePOST(req: NextRequest) {
  const limit = await rateLimit(LIMITS.unsubscribeFeedback, clientAddress(req.headers));
  if (!limit.allowed) throw new HttpError(429, 'Too many attempts. Please wait a minute and try again.');

  const body = await req.json();

  const contactId = await verifyUnsubscribeFeedbackToken(body?.token);
  if (!contactId) {
    throw new HttpError(403, 'This page has expired. Please use the unsubscribe link in your email again.');
  }

  const parsed = parseUnsubscribeFeedback(body);
  if (!parsed.ok) throw new HttpError(400, parsed.error);
  const { reason, preferredFrequency, comment } = parsed.value;

  const contact = await db.contact.findUnique({ where: { id: contactId }, select: { status: true } });
  if (contact?.status === 'UNSUBSCRIBED') {
    await db.unsubscribeFeedback.upsert({
      where: { contactId },
      create: { contactId, reason, preferredFrequency, comment },
      update: { reason, preferredFrequency, comment },
    });
  }

  return NextResponse.json({ success: true });
}

export const POST = route.public(handlePOST);
