import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { audienceWhere, AudienceError } from '@/lib/segments/audience';
import { planCampaignBatch, parseScheduledAt, processCampaign } from '@/lib/campaigns/queue';
import { route } from '@/lib/http/route';
import { getEmailSettings } from '@/lib/email/delivery';
import { sendingStopped, stoppedMessage } from '@/lib/deliverability/sending-stop';
import { SENDER_ADDRESS_MISSING, senderAddressMissing } from '@/lib/email/settings';
import { hasBlock } from '@/lib/deliverability/presend';
import { checkDraft } from '@/lib/deliverability/presend-context';

/**
 * Queues a campaign. The first batch goes out in this request, so a small list is
 * sent before the page moves on; the one-minute tick sends the rest. With
 * `scheduledAt` in the future nothing is sent until then.
 */
async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const {
    title,
    subject,
    previewText: rawPreviewText,
    designJson,
    htmlContent,
    senderName,
    senderEmail: rawSenderEmail,
    audienceType = 'ALL',
    targetTags = [],
    segmentId,
    filterConfig,
  } = body;
  const previewText = rawPreviewText ? String(rawPreviewText) : null;
  const senderEmail = rawSenderEmail ? String(rawSenderEmail) : null;

  if (!subject || !htmlContent) {
    return NextResponse.json({ success: false, error: 'Subject and HTML content are required' }, { status: 400 });
  }

  const settings = await getEmailSettings();
  if (senderAddressMissing(settings)) {
    return NextResponse.json({ success: false, error: SENDER_ADDRESS_MISSING }, { status: 400 });
  }

  // Same resolution as the composer's recipient count
  let recipientsCount: number;
  let scheduledAt: Date | null;
  try {
    scheduledAt = parseScheduledAt(body.scheduledAt);
    recipientsCount = await db.contact.count({
      where: await audienceWhere({ audienceType, targetTags, segmentId, filterConfig }),
    });
  } catch (err) {
    if (err instanceof AudienceError) {
      return NextResponse.json({ success: false, error: err.message }, { status: 400 });
    }
    throw err;
  }

  // Scheduling for later stays possible; the tick holds the campaign back until the stop is lifted.
  if (!scheduledAt) {
    const stop = await sendingStopped();
    if (stop.stopped) {
      return NextResponse.json({ success: false, error: stoppedMessage(stop.reason) }, { status: 409 });
    }
  }

  if (recipientsCount === 0) {
    return NextResponse.json(
      { success: false, error: 'No active subscribed contacts matched the chosen audience criteria.' },
      { status: 404 }
    );
  }

  const checks = await checkDraft(
    { subject: String(subject), previewText, html: String(htmlContent), fromEmail: senderEmail },
    settings
  );
  if (hasBlock(checks)) {
    return NextResponse.json({ success: false, error: 'Fix the blocking checks before sending', checks }, { status: 422 });
  }

  const broadcast = await db.broadcast.create({
    data: {
      title: title || subject,
      subject,
      previewText,
      designJson: designJson || null,
      htmlContent,
      senderName: senderName || null,
      senderEmail,
      audienceType,
      targetTags: Array.isArray(targetTags) ? JSON.stringify(targetTags) : typeof targetTags === 'string' ? targetTags : '[]',
      segmentId: segmentId || null,
      filterConfig: filterConfig || null,
      status: scheduledAt ? 'SCHEDULED' : 'SENDING',
      scheduledAt,
      recipientsCount,
    },
  });

  let deliveredCount = 0;
  let status = broadcast.status;
  if (!scheduledAt) {
    try {
      const plan = await planCampaignBatch(20);
      const result = await processCampaign(broadcast.id, {
        remaining: plan.size,
        deadline: Date.now() + 20_000,
        spacingMs: plan.spacingMs,
      });
      deliveredCount = result.sent;
      if (result.finished) status = result.sent > 0 ? 'SENT' : 'FAILED';
    } catch (error) {
      // The campaign stays queued; the tick picks it up.
      console.error('First campaign batch failed:', error);
    }
  }

  return NextResponse.json({
    success: true,
    broadcastId: broadcast.id,
    recipientsCount,
    deliveredCount,
    status,
    scheduledAt: scheduledAt?.toISOString() ?? null,
  });
}

export const POST = route('campaigns:send', handlePOST);
