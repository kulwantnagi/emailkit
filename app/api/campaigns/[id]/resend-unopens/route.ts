import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { planCampaignBatch, processCampaign, unopenedWhere } from '@/lib/campaigns/queue';
import { route } from '@/lib/http/route';
import { getEmailSettings } from '@/lib/email/delivery';
import { sendingStopped, stoppedMessage } from '@/lib/deliverability/sending-stop';
import { SENDER_ADDRESS_MISSING, senderAddressMissing } from '@/lib/email/settings';
import { hasBlock } from '@/lib/deliverability/presend';
import { checkDraft } from '@/lib/deliverability/presend-context';

// GET: Returns unopened subscriber count and details for the broadcast
async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const originalBroadcast = await db.broadcast.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      subject: true,
      status: true,
      recipientsCount: true,
      openedCount: true,
    },
  });

  if (!originalBroadcast) {
    return NextResponse.json({ success: false, error: 'Broadcast not found' }, { status: 404 });
  }

  // Delivered the original, never opened it, still subscribed
  const unopenedCount = await db.contact.count({ where: unopenedWhere(id) });

  return NextResponse.json({
    success: true,
    data: {
      originalId: originalBroadcast.id,
      originalSubject: originalBroadcast.subject,
      suggestedSubject: `Did you miss this? ${originalBroadcast.subject}`,
      unopenedCount,
      totalRecipients: originalBroadcast.recipientsCount,
      openedCount: originalBroadcast.openedCount,
    },
  });
}

// POST: queue the resend. Its recipients are worked out batch by batch, like any campaign.
async function handlePOST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const { subject: customSubject, senderName, senderEmail } = body;

  const original = await db.broadcast.findUnique({ where: { id } });
  if (!original) {
    return NextResponse.json({ success: false, error: 'Original broadcast not found' }, { status: 404 });
  }

  const stop = await sendingStopped();
  if (stop.stopped) {
    return NextResponse.json({ success: false, error: stoppedMessage(stop.reason) }, { status: 409 });
  }

  const settings = await getEmailSettings();
  if (senderAddressMissing(settings)) {
    return NextResponse.json({ success: false, error: SENDER_ADDRESS_MISSING }, { status: 400 });
  }

  const unopenedCount = await db.contact.count({ where: unopenedWhere(id) });
  if (unopenedCount === 0) {
    return NextResponse.json({
      success: false,
      error: 'There are no unopened subscribers available to resend to.',
    }, { status: 400 });
  }

  const resendSubject = String(customSubject || `Did you miss this? ${original.subject}`);
  const checks = await checkDraft(
    {
      subject: resendSubject,
      previewText: original.previewText,
      html: original.htmlContent,
      fromEmail: senderEmail || original.senderEmail,
    },
    settings
  );
  if (hasBlock(checks)) {
    return NextResponse.json({ success: false, error: 'Fix the blocking checks before sending', checks }, { status: 422 });
  }

  const resendBroadcast = await db.broadcast.create({
    data: {
      title: `Resend: ${original.title || original.subject}`,
      subject: resendSubject,
      previewText: original.previewText,
      designJson: original.designJson as any,
      htmlContent: original.htmlContent,
      senderName: senderName || original.senderName,
      senderEmail: senderEmail || original.senderEmail,
      audienceType: original.audienceType,
      isResend: true,
      resendParentId: original.id,
      status: 'SENDING',
      recipientsCount: unopenedCount,
    },
  });

  let deliveredCount = 0;
  try {
    const plan = await planCampaignBatch(20);
    const result = await processCampaign(resendBroadcast.id, {
      remaining: plan.size,
      deadline: Date.now() + 20_000,
      spacingMs: plan.spacingMs,
    });
    deliveredCount = result.sent;
  } catch (error) {
    console.error('First resend batch failed:', error);
  }

  return NextResponse.json({
    success: true,
    resendBroadcastId: resendBroadcast.id,
    recipientsCount: unopenedCount,
    deliveredCount,
  });
}

export const GET = route('read', handleGET);
export const POST = route('campaigns:send', handlePOST);
