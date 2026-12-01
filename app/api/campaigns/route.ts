import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET() {
  const broadcasts = await db.broadcast.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      segment: true,
    },
  });

  const totalBroadcasts = broadcasts.length;
  const totalSent = broadcasts.reduce((acc, b) => acc + b.recipientsCount, 0);
  const totalDelivered = broadcasts.reduce((acc, b) => acc + b.deliveredCount, 0);
  const totalOpened = broadcasts.reduce((acc, b) => acc + b.openedCount, 0);
  const avgOpenRate = totalDelivered > 0 ? ((totalOpened / totalDelivered) * 100).toFixed(1) : '0.0';
  const mappedBroadcasts = broadcasts.map((b) => ({
    ...b,
    targetTags: typeof b.targetTags === 'string' ? JSON.parse(b.targetTags || '[]') : b.targetTags || [],
  }));

  return NextResponse.json({
    success: true,
    data: mappedBroadcasts,
    stats: {
      totalBroadcasts,
      totalSent,
      totalDelivered,
      totalOpened,
      avgOpenRate,
    },
  });
}

async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const {
    title,
    subject,
    previewText,
    designJson,
    htmlContent,
    senderName,
    senderEmail,
    audienceType,
    targetTags,
    segmentId,
    filterConfig,
  } = body;

  if (!subject || !htmlContent) {
    return NextResponse.json({ success: false, error: 'Subject and HTML content are required' }, { status: 400 });
  }

  const broadcast = await db.broadcast.create({
    data: {
      title: title || subject,
      subject,
      previewText: previewText || null,
      designJson: designJson || null,
      htmlContent,
      senderName: senderName || null,
      senderEmail: senderEmail || null,
      audienceType: audienceType || 'ALL',
      targetTags: Array.isArray(targetTags) ? JSON.stringify(targetTags) : (typeof targetTags === 'string' ? targetTags : '[]'),
      segmentId: segmentId || null,
      filterConfig: filterConfig || null,
      status: 'DRAFT',
    },
  });

  return NextResponse.json({ success: true, data: broadcast });
}

export const GET = route('read', handleGET);
export const POST = route('content:write', handlePOST);
