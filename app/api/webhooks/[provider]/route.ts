import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { HttpError, route } from '@/lib/http/route';
import { webhookToken } from '@/lib/email/links';
import { decryptSecret } from '@/lib/crypto/vault';
import { presentedToken, tokenMatches, verifySnsSignature, verifySvixSignature } from '@/lib/email/webhook-auth';
import {
  isSnsUrl,
  parseBrevoEvent,
  parseResendEvent,
  parseSesEvent,
  recordDeliveryEvent,
  type DeliveryEvent,
} from '@/lib/email/bounces';

/**
 * Delivery, delay, rejection, bounce and spam-complaint notifications from the email provider.
 *
 *   /api/webhooks/brevo    Brevo does not sign its calls. The token is sent in the
 *                          Authorization header (or, as a fallback, ?token= in the address).
 *   /api/webhooks/resend   Every call is verified with Resend's signing secret, saved in
 *                          Settings. Until one is saved, calls are refused.
 *   /api/webhooks/ses      Amazon SNS. The token in the address ties the call to this
 *                          installation, and Amazon's signature on every message is verified.
 */
async function handlePOST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!['brevo', 'resend', 'ses'].includes(provider)) throw new HttpError(404, 'Unknown provider');

  const raw = await req.text();
  const url = new URL(req.url);
  const hasToken = tokenMatches(presentedToken(req.headers, url), webhookToken());

  if (provider === 'resend') {
    const settings = await db.emailSetting.findUnique({
      where: { id: 'default' },
      select: { resendWebhookSecret: true },
    });
    const webhookSecret = decryptSecret(settings?.resendWebhookSecret);
    const signed = webhookSecret
      ? verifySvixSignature({
          secret: webhookSecret,
          id: req.headers.get('svix-id'),
          timestamp: req.headers.get('svix-timestamp'),
          signatures: req.headers.get('svix-signature'),
          body: raw,
        })
      : false; // no signing secret saved yet: nothing can be trusted
    if (!signed) throw new HttpError(401, 'Unauthorized');
  } else if (!hasToken) {
    throw new HttpError(401, 'Unauthorized');
  }

  // SNS posts JSON with a text/plain content type, so the raw text is parsed for every provider.
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }

  let problems: DeliveryEvent[] = [];

  if (provider === 'brevo') {
    problems = parseBrevoEvent(body);
  } else if (provider === 'resend') {
    problems = parseResendEvent(body);
  } else {
    if (!body || typeof body !== 'object' || !(await verifySnsSignature(body))) {
      throw new HttpError(401, 'The message is not signed by Amazon SNS');
    }
    if (body.Type === 'SubscriptionConfirmation') {
      if (!isSnsUrl(body.SubscribeURL)) throw new HttpError(400, 'Unexpected subscription address');
      const confirmed = await fetch(body.SubscribeURL);
      return NextResponse.json({ success: confirmed.ok, confirmed: confirmed.ok });
    }
    if (body.Type === 'Notification') {
      let message: any = body.Message;
      try {
        if (typeof message === 'string') message = JSON.parse(message);
      } catch {
        message = null;
      }
      problems = parseSesEvent(message);
    }
  }

  let recorded = 0;
  for (const problem of problems.slice(0, 100)) {
    try {
      await recordDeliveryEvent(problem);
      recorded++;
    } catch (error) {
      console.error('Could not record a delivery event:', error);
    }
  }

  return NextResponse.json({ success: true, recorded });
}

export const POST = route.public(handlePOST);
