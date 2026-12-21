import { NextRequest, NextResponse } from 'next/server';
import { contactIntake } from '@/lib/contacts/intake';
import { verifyLink } from '@/lib/email/links';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';
import { route } from '@/lib/http/route';
import { parseWebhookPayload } from '@/lib/workflows/webhook-parser';

function extractToken(req: NextRequest): string {
  const url = new URL(req.url);
  return (
    url.searchParams.get('token') ||
    url.searchParams.get('secret') ||
    req.headers.get('x-webhook-token') ||
    req.headers.get('x-webhook-secret') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    ''
  ).trim();
}

function authErrorResponse(req: NextRequest): NextResponse | null {
  if (!process.env.AUTH_SECRET && !process.env.NEON_AUTH_COOKIE_SECRET) {
    return NextResponse.json(
      { success: false, error: 'Webhook authentication is not configured (AUTH_SECRET missing).' },
      { status: 503 }
    );
  }
  const token = extractToken(req);
  if (!verifyLink(token, 'webhook', 'leads-inbound')) {
    return NextResponse.json(
      { success: false, error: 'Unauthorized: invalid or missing webhook token.' },
      { status: 401 }
    );
  }
  return null;
}

function parseListField(value: unknown): string[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function extractTagsAndMeta(rawBody: unknown, queryParams: Record<string, string>) {
  const body = rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody) ? (rawBody as Record<string, any>) : {};
  const tagNames = [
    ...parseListField(queryParams.tag),
    ...parseListField(queryParams.tags),
    ...parseListField(queryParams.tagNames),
    ...parseListField(body.tag),
    ...parseListField(body.tags),
    ...parseListField(body.tagNames),
  ];
  const tagIds = [
    ...parseListField(queryParams.tagId),
    ...parseListField(queryParams.tagIds),
    ...parseListField(body.tagId),
    ...parseListField(body.tagIds),
  ];

  const leadSource = String(body.source || queryParams.source || '').trim();
  return {
    tagNames: Array.from(new Set(tagNames)),
    tagIds: Array.from(new Set(tagIds)),
    leadSource: leadSource || null,
  };
}

function queryParamsOf(req: NextRequest): Record<string, string> {
  const url = new URL(req.url);
  const queryParams: Record<string, string> = {};
  url.searchParams.forEach((val, key) => {
    if (key !== 'token' && key !== 'secret') {
      queryParams[key] = val;
    }
  });
  return queryParams;
}

async function readBody(req: NextRequest): Promise<unknown> {
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await req.json();
    } catch {
      return {};
    }
  }
  if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
    try {
      const formData = await req.formData();
      const out: Record<string, any> = {};
      formData.forEach((val, key) => {
        out[key] = val;
      });
      return out;
    } catch {
      return {};
    }
  }
  const text = await req.text().catch(() => '');
  return text || {};
}

async function captureLead(rawBody: unknown, queryParams: Record<string, string>) {
  const extracted = parseWebhookPayload(rawBody, queryParams);
  if (!extracted.email) {
    return NextResponse.json(
      {
        success: false,
        error: 'A valid email address is required (e.g. email, email_address, customer_email).',
      },
      { status: 400 }
    );
  }

  const { tagNames, tagIds, leadSource } = extractTagsAndMeta(rawBody, queryParams);
  const customFields = { ...extracted.customFields };
  if (leadSource) {
    customFields.leadSource = leadSource;
  }

  try {
    const result = await contactIntake.capture(
      {
        email: extracted.email,
        firstName: extracted.firstName,
        lastName: extracted.lastName,
        phone: extracted.phone,
        customFields,
        tagIds,
        tagNames,
      },
      { kind: 'WEBHOOK', workflowId: 'leads-inbound' }
    );

    return NextResponse.json(
      {
        success: true,
        created: result.created,
        contact: {
          id: result.contact.id,
          email: result.contact.email,
          firstName: result.contact.firstName,
          lastName: result.contact.lastName,
          status: result.contact.status,
        },
        addedTagIds: result.addedTagIds,
      },
      { status: result.created ? 201 : 200 }
    );
  } catch (err: any) {
    const message = err?.message || 'Failed to add lead';
    const status = message.toLowerCase().includes('suppression') ? 409 : 400;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}

async function handleGET(req: NextRequest) {
  const authErr = authErrorResponse(req);
  if (authErr) return authErr;

  const limit = await rateLimit(LIMITS.leadsWebhook, clientAddress(req.headers));
  if (!limit.allowed) {
    return NextResponse.json(
      { success: false, error: 'Too many requests. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const queryParams = queryParamsOf(req);
  const extracted = parseWebhookPayload({}, queryParams);
  if (extracted.email) {
    return captureLead({}, queryParams);
  }

  return NextResponse.json({
    success: true,
    message: 'Inbound leads webhook is active and ready (Zapier, Pabbly, Make, n8n).',
    method: 'POST',
    contentTypes: ['application/json', 'application/x-www-form-urlencoded'],
    fields: {
      required: ['email (or email_address, customer_email)'],
      optional: ['firstName', 'lastName', 'name', 'phone', 'tags (array or comma-separated)', 'source', 'any custom fields'],
    },
  });
}

async function handlePOST(req: NextRequest) {
  const authErr = authErrorResponse(req);
  if (authErr) return authErr;

  const limit = await rateLimit(LIMITS.leadsWebhook, clientAddress(req.headers));
  if (!limit.allowed) {
    return NextResponse.json(
      { success: false, error: 'Too many requests. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
    );
  }

  const rawBody = await readBody(req);
  const queryParams = queryParamsOf(req);
  return captureLead(rawBody, queryParams);
}

export const GET = route.public(handleGET);
export const POST = route.public(handlePOST);
