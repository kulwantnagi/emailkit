import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET() {
  const sequences = await db.sequence.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      emails: {
        select: {
          id: true,
          order: true,
          subject: true,
          sentCount: true,
          openedCount: true,
          delayDays: true,
          delayHours: true,
        },
        orderBy: { order: 'asc' },
      },
      _count: {
        select: {
          subscribers: true,
          emails: true,
        },
      },
    },
  });

  // Also get active subscriber counts
  const activeSubscribersCount = await db.sequenceSubscriber.groupBy({
    by: ['sequenceId'],
    where: { status: 'ACTIVE' },
    _count: { contactId: true },
  });

  const activeCountMap = new Map(
    activeSubscribersCount.map((item) => [item.sequenceId, item._count.contactId])
  );

  const enriched = sequences.map((seq) => {
    const totalSent = seq.emails.reduce((acc, e) => acc + e.sentCount, 0);
    const totalOpened = seq.emails.reduce((acc, e) => acc + e.openedCount, 0);
    const openRate = totalSent > 0 ? ((totalOpened / totalSent) * 100).toFixed(1) : '0.0';

    return {
      ...seq,
      activeSubscribers: activeCountMap.get(seq.id) || 0,
      totalSent,
      totalOpened,
      openRate,
    };
  });

  return NextResponse.json({ success: true, data: enriched });
}

async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const { name, description } = body;

  if (!name?.trim()) {
    return NextResponse.json({ success: false, error: 'Sequence name is required' }, { status: 400 });
  }

  const sequence = await db.sequence.create({
    data: {
      name: name.trim(),
      description: description?.trim() || null,
      status: 'ACTIVE',
      emails: {
        create: [
          {
            order: 0,
            delayDays: 0,
            delayHours: 0,
            subject: 'Welcome to our newsletter! 👋',
            previewText: 'Thanks for joining us, here is what to expect.',
            htmlContent: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1e293b; line-height: 1.6;">
<h1 style="font-size: 24px; font-weight: 800; color: #0f172a; margin-bottom: 16px;">Welcome, {{firstName}}! 👋</h1>
<p style="font-size: 15px; margin-bottom: 16px;">Thank you for joining our community! We are excited to have you with us.</p>
<p style="font-size: 15px; margin-bottom: 16px;">Over the next few days, we will be sharing our most impactful insights directly to your inbox.</p>
<p style="font-size: 15px; margin-bottom: 24px;">If you have any questions, just hit reply to this email!</p>
<hr style="border: none; border-top: 1px solid #e2e8f0; margin: 32px 0 16px;" />
<p style="font-size: 12px; color: #94a3b8; text-align: center;">You received this email because you subscribed to our list.<br /><a href="{{unsubscribeUrl}}" style="color: #64748b; text-decoration: underline;">Unsubscribe</a></p>
</div>`,
            status: 'ACTIVE',
          },
        ],
      },
    },
    include: {
      emails: true,
    },
  });

  return NextResponse.json({ success: true, data: sequence });
}

export const GET = route('read', handleGET);
export const POST = route('content:write', handlePOST);
