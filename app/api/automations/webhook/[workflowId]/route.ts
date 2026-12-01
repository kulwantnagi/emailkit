import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { contactIntake } from '@/lib/contacts/intake';
import { triggerWorkflow } from '@/lib/workflows/executor';
import { parseWebhookPayload } from '@/lib/workflows/webhook-parser';
import { route } from '@/lib/http/route';
import { clientAddress, LIMITS, rateLimit } from '@/lib/http/rate-limit';

function verifyWebhookSecret(req: NextRequest, workflow: any): boolean {
  const triggerConfig = (workflow.triggerConfig as Record<string, any>) || {};
  const expectedSecret = triggerConfig.secret || triggerConfig.webhookSecret;
  if (!expectedSecret || typeof expectedSecret !== 'string') {
    return true; // No secret configured on this workflow
  }

  const incomingSecret =
    req.headers.get('x-webhook-secret') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ||
    new URL(req.url).searchParams.get('secret') ||
    '';

  const expectedBuf = Buffer.from(expectedSecret);
  const incomingBuf = Buffer.from(incomingSecret);

  return (
    expectedBuf.length === incomingBuf.length &&
    timingSafeEqual(expectedBuf, incomingBuf)
  );
}

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await params;

    const limit = await rateLimit(LIMITS.automationsWebhook, `${workflowId}:${clientAddress(req.headers)}`);
    if (!limit.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many requests. Please wait a minute and try again.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const workflow = await db.workflow.findUnique({
      where: { id: workflowId },
    });

    if (!workflow || workflow.status !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, error: 'Workflow not found or not active' },
        { status: 404 }
      );
    }

    if (!verifyWebhookSecret(req, workflow)) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: invalid webhook secret' },
        { status: 401 }
      );
    }

    // Extract query parameters
    const url = new URL(req.url);
    const queryParams: Record<string, string> = {};
    url.searchParams.forEach((val, key) => {
      queryParams[key] = val;
    });

    // If GET includes an email, process it as a webhook trigger
    const extracted = parseWebhookPayload({}, queryParams);

    if (extracted.email) {
      return await processWebhookExecution(workflow, extracted);
    }

    // Otherwise, return endpoint readiness confirmation (great for Zapier/Make URL verification)
    return NextResponse.json({
      success: true,
      message: 'Webhook endpoint active and ready to receive events',
      instructions: {
        method: 'POST',
        contentType: 'application/json or application/x-www-form-urlencoded',
        supportedFields: ['email (required)', 'name / firstName / lastName', 'phone / mobile', 'any custom fields'],
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Webhook verification failed' },
      { status: 500 }
    );
  }
}

async function handlePOST(
  req: NextRequest,
  { params }: { params: Promise<{ workflowId: string }> }
) {
  try {
    const { workflowId } = await params;

    const limit = await rateLimit(LIMITS.automationsWebhook, `${workflowId}:${clientAddress(req.headers)}`);
    if (!limit.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many requests. Please wait a minute and try again.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
      );
    }

    const workflow = await db.workflow.findUnique({
      where: { id: workflowId },
    });

    if (!workflow || workflow.status !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, error: 'Workflow not found or not active' },
        { status: 404 }
      );
    }

    if (!verifyWebhookSecret(req, workflow)) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: invalid webhook secret' },
        { status: 401 }
      );
    }

    // Extract query parameters
    const url = new URL(req.url);
    const queryParams: Record<string, string> = {};
    url.searchParams.forEach((val, key) => {
      queryParams[key] = val;
    });

    // Read body content
    let rawBody: any = null;
    const contentType = req.headers.get('content-type') || '';

    try {
      if (contentType.includes('application/json')) {
        rawBody = await req.json();
      } else if (
        contentType.includes('application/x-www-form-urlencoded') ||
        contentType.includes('multipart/form-data')
      ) {
        const formData = await req.formData();
        const formObj: Record<string, any> = {};
        formData.forEach((val, key) => {
          formObj[key] = val;
        });
        rawBody = formObj;
      } else {
        // Fallback to text
        const text = await req.text();
        try {
          rawBody = JSON.parse(text);
        } catch {
          rawBody = text;
        }
      }
    } catch {
      rawBody = {};
    }

    // Parse and extract structured contact data (email, name, phone, all custom fields)
    const extracted = parseWebhookPayload(rawBody, queryParams);

    return await processWebhookExecution(workflow, extracted);
  } catch (error: any) {
    console.error('Webhook processing error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to process webhook' },
      { status: 400 }
    );
  }
}

/**
 * Common execution logic for both POST and GET webhook payloads
 */
async function processWebhookExecution(workflow: any, extracted: any) {
  let contact: any = null;

  // 1. If an email was captured, capture the contact (and attach the workflow's list/tag)
  if (extracted.email) {
    const triggerConfig = (workflow.triggerConfig as Record<string, any>) || {};
    const res = await contactIntake.capture(
      {
        email: extracted.email,
        firstName: extracted.firstName,
        lastName: extracted.lastName,
        phone: extracted.phone,
        customFields: extracted.customFields || {},
        tagIds: triggerConfig.listId ? [triggerConfig.listId] : [],
      },
      { kind: 'WEBHOOK', workflowId: workflow.id }
    );
    contact = res.contact;
  }

  // 3. Record the latest webhook payload on the workflow for live UI debugging & testing
  // Re-read so a canvas save made while this request ran isn't overwritten.
  const latest = await db.workflow.findUnique({ where: { id: workflow.id }, select: { triggerConfig: true } });
  const updatedTriggerConfig = {
    ...((latest?.triggerConfig as Record<string, any>) || {}),
    lastWebhookReceivedAt: new Date().toISOString(),
    lastWebhookPayload: extracted.allData,
    lastWebhookContact: contact
      ? {
          id: contact.id,
          email: contact.email,
          firstName: contact.firstName,
          lastName: contact.lastName,
          phone: contact.phone,
        }
      : null,
  };

  await db.workflow.update({
    where: { id: workflow.id },
    data: { triggerConfig: updatedTriggerConfig },
  });

  // 4. Trigger the automation workflow run
  const runPayload = {
    ...extracted.allData,
    email: extracted.email || contact?.email,
    firstName: extracted.firstName || contact?.firstName,
    lastName: extracted.lastName || contact?.lastName,
    phone: extracted.phone || contact?.phone,
    customFields: extracted.customFields,
  };

  const runId = await triggerWorkflow(workflow.id, runPayload, contact?.id);

  return NextResponse.json({
    success: true,
    message: 'Webhook captured and automation triggered successfully',
    runId,
  });
}

export const GET = route.public(handleGET);
export const POST = route.public(handlePOST);
