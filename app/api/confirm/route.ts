import { NextRequest, NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { verifyLink } from '@/lib/email/links';
import { confirmOptIn } from '@/lib/contacts/opt-in';

/** The link in a double opt-in confirmation email. */
async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const contactId = searchParams.get('c') || '';
  const page = new URL('/subscribed', req.url);

  if (!contactId || !verifyLink(searchParams.get('s'), 'confirm', contactId)) {
    page.searchParams.set('status', 'invalid');
    return NextResponse.redirect(page, 303);
  }

  try {
    const result = await confirmOptIn(contactId);
    if (result.confirmed && result.redirectUrl && /^https?:\/\//i.test(result.redirectUrl)) {
      return NextResponse.redirect(result.redirectUrl, 303);
    }
    if (!result.confirmed) page.searchParams.set('status', 'invalid');
  } catch (error) {
    console.error('Subscription confirmation failed:', error);
    page.searchParams.set('status', 'error');
  }
  return NextResponse.redirect(page, 303);
}

export const GET = route.public(handleGET);
