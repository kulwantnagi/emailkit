import { NextRequest, NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { verifyLink } from '@/lib/email/links';
import { keepSubscribed } from '@/lib/deliverability/cleanup';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';

/**
 * The "Yes, keep sending them" link in the last-chance email. Opening it changes nothing, because link
 * scanners open links too: only pressing the button on the page (a POST) does.
 */

function page(body: string, status = 200): NextResponse {
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Your subscription</title></head>
<body style="margin: 0; padding: 64px 16px; text-align: center; background: #F7F5F2; color: #1A1A1A; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">${body}</body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );
}

/** The contact id, when the link's signature is good. */
function signedContact(req: NextRequest): { id: string; signature: string } | null {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('c') || '';
  const signature = searchParams.get('s') || '';
  return id && verifyLink(signature, 'keep', id) ? { id, signature } : null;
}

const invalid = () =>
  page('<h1 style="font-size: 22px;">This link isn’t valid</h1><p>Please use the button in the email we sent you.</p>', 400);

async function handleGET(req: NextRequest) {
  const link = signedContact(req);
  if (!link) return invalid();
  const action = `/api/keep?c=${encodeURIComponent(link.id)}&amp;s=${encodeURIComponent(link.signature)}`;
  return page(
    `<h1 style="font-size: 22px;">Keep getting our emails?</h1>
<form method="post" action="${action}"><button type="submit" style="background: #8BE600; color: #0B0B0B; font-weight: 700; font-size: 15px; border: 0; padding: 12px 28px; border-radius: 10px; cursor: pointer;">Yes, keep sending them</button></form>`
  );
}

async function handlePOST(req: NextRequest) {
  const limit = await rateLimit(LIMITS.preferences, clientAddress(req.headers));
  if (!limit.allowed) return page('<p>Too many attempts. Please wait a minute and try again.</p>', 429);

  const link = signedContact(req);
  if (!link) return invalid();
  const target = new URL('/kept', req.url);
  if (!(await keepSubscribed(link.id))) target.searchParams.set('status', 'off');
  return NextResponse.redirect(target, 303);
}

export const GET = route.public(handleGET);
export const POST = route.public(handlePOST);
