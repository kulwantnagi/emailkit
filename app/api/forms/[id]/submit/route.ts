import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { webUrlOrNull } from '@/lib/forms/web-url';
import { contactIntake, normalizeEmail } from '@/lib/contacts/intake';
import { route } from '@/lib/http/route';
import { AddressRejectedError } from '@/lib/deliverability/address-check';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';
import { startDoubleOptIn } from '@/lib/contacts/opt-in';
import { APP_URL } from '@/lib/config/app';
import { decryptSecret } from '@/lib/crypto/vault';
import { verifyTurnstile } from '@/lib/deliverability/turnstile';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

async function handleOPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

async function handlePOST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: formId } = await params;

    // Validate formId
    if (!formId || typeof formId !== 'string' || formId.length > 64) {
      return NextResponse.json(
        { success: false, error: 'Invalid form ID' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    // Guard against oversized payload / JSON bomb (DoS protection)
    const contentLength = req.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > 65536) {
      return NextResponse.json(
        { success: false, error: 'Payload too large' },
        { status: 413, headers: CORS_HEADERS }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { email, firstName, lastName } = body;

    // Honeypot: the "website" field is hidden from people, so only a bot fills it in.
    // Answer as if it worked, and do nothing.
    if (typeof body.website === 'string' && body.website.trim() !== '') {
      return NextResponse.json(
        { success: true, message: 'Thank you for subscribing!', redirectUrl: null, awaitingConfirmation: false },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const ip = clientAddress(req.headers);
    const limit = await rateLimit(LIMITS.formSubmit, `${formId}:${ip}`);
    if (!limit.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many attempts. Please wait a minute and try again.' },
        { status: 429, headers: { ...CORS_HEADERS, 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    // RFC 5321 length check + email format validation
    if (typeof email !== 'string' || email.length > 254 || !normalizeEmail(email)) {
      return NextResponse.json(
        { success: false, error: 'A valid email address is required (maximum 254 characters)' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const form = await db.form.findUnique({
      where: { id: formId },
    });

    if (!form || form.status !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, error: 'Form is not active or does not exist' },
        { status: 404, headers: CORS_HEADERS }
      );
    }

    // Turnstile runs only when both keys are saved. If Cloudflare cannot be reached the signup
    // goes through, still rate limited.
    const keys = await db.emailSetting.findUnique({
      where: { id: 'default' },
      select: { turnstileSiteKey: true, turnstileSecret: true },
    });
    const turnstileSecret = keys?.turnstileSiteKey ? decryptSecret(keys.turnstileSecret) : '';
    if (turnstileSecret) {
      const token = typeof body.turnstileToken === 'string' ? body.turnstileToken : null;
      if ((await verifyTurnstile(token, ip === 'unknown' ? null : ip, turnstileSecret)) === 'fail') {
        return NextResponse.json(
          { success: false, error: 'Please complete the check that you are not a robot, then try again.' },
          { status: 403, headers: CORS_HEADERS }
        );
      }
    }

    const cleanEmail = normalizeEmail(email)!;
    const cleanFirstName = typeof firstName === 'string' ? firstName.slice(0, 100).trim() : null;
    const cleanLastName = typeof lastName === 'string' ? lastName.slice(0, 100).trim() : null;

    // DPDPA 2023 Sec 6 (Notice and Consent) Evidence Audit Record
    const consentMetadata = {
      dpdpaConsent: {
        status: form.doubleOptIn ? 'PENDING_DOUBLE_OPT_IN' : 'GRANTED',
        noticeVersion: 'v1.0',
        formId: form.id,
        formTitle: form.title,
        method: form.doubleOptIn ? 'DOUBLE_OPT_IN' : 'EXPLICIT_FORM_SUBMIT',
        timestamp: new Date().toISOString(),
        ipAddress: ip,
      },
    };

    let awaitingConfirmation = false;
    if (form.doubleOptIn) {
      // Always the configured address, never one taken from the request.
      const baseUrl = APP_URL;
      const outcome = await startDoubleOptIn(
        { email: cleanEmail, firstName: cleanFirstName, lastName: cleanLastName, customFields: consentMetadata },
        form,
        baseUrl
      );
      // A held confirmation is sent later, so the person is told the same thing.
      awaitingConfirmation = outcome === 'pending' || outcome === 'held';
      if (outcome === 'already_subscribed') {
        // Already confirmed once: treat it as a normal submission (tag, events).
        await contactIntake.capture(
          { email: cleanEmail, firstName: cleanFirstName, lastName: cleanLastName, tagIds: form.tagId ? [form.tagId] : [], customFields: consentMetadata },
          { kind: 'FORM', formId: form.id }
        );
      }
      // 'blocked' (bounced or complained) falls through and answers like any other signup.
    } else {
      // Creates or re-subscribes the contact, applies the form's tag, and fires
      // CONTACT_SUBSCRIBED / TAG_ADDED / FORM_SUBMITTED for rules and workflows.
      await contactIntake.capture(
        { email: cleanEmail, firstName: cleanFirstName, lastName: cleanLastName, tagIds: form.tagId ? [form.tagId] : [], customFields: consentMetadata },
        { kind: 'FORM', formId: form.id }
      );
    }

    // 3. Record FormSubmission and increment count
    await db.formSubmission.create({
      data: {
        formId: form.id,
        email: cleanEmail,
      },
    });

    await db.form.update({
      where: { id: form.id },
      data: {
        submissionsCount: { increment: 1 },
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: awaitingConfirmation
          ? 'Almost done! Check your inbox and click the link to confirm your subscription.'
          : form.successMessage || 'Thank you for subscribing!',
        // The redirect waits for the confirmation click when one is needed.
        redirectUrl: awaitingConfirmation ? null : webUrlOrNull(form.redirectUrl),
        awaitingConfirmation,
      },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (error: any) {
    if (error instanceof AddressRejectedError) {
      return NextResponse.json(
        { success: false, error: error.message, suggestion: error.suggestion, hint: error.hint },
        { status: 422, headers: CORS_HEADERS }
      );
    }
    console.error('Form submission error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Submission failed' },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

export const OPTIONS = route.public(handleOPTIONS);
export const POST = route.public(handlePOST);
