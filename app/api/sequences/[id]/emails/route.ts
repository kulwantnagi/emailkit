import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handlePOST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: sequenceId } = await params;
  const body = await req.json();
  const { subject, previewText, htmlContent, delayDays, delayHours, status } = body;

  if (!subject?.trim()) {
    return NextResponse.json({ success: false, error: 'Subject is required' }, { status: 400 });
  }

  // Get highest current order
  const lastEmail = await db.sequenceEmail.findFirst({
    where: { sequenceId },
    orderBy: { order: 'desc' },
    select: { order: true },
  });

  const nextOrder = (lastEmail?.order ?? -1) + 1;

  const email = await db.sequenceEmail.create({
    data: {
      sequenceId,
      order: nextOrder,
      subject: subject.trim(),
      previewText: previewText?.trim() || null,
      htmlContent: htmlContent || '<p>Hello {{firstName}},</p><p>Write your message here.</p>',
      delayDays: delayDays !== undefined ? parseInt(delayDays, 10) : 1,
      delayHours: delayHours !== undefined ? parseInt(delayHours, 10) : 0,
      status: status || 'ACTIVE',
    },
  });

  return NextResponse.json({ success: true, data: email });
}

async function handlePUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: sequenceId } = await params;
  const body = await req.json();
  const { orderedEmailIds } = body; // Array of email IDs in desired order

  if (!Array.isArray(orderedEmailIds)) {
    return NextResponse.json({ success: false, error: 'orderedEmailIds array is required' }, { status: 400 });
  }

  for (let i = 0; i < orderedEmailIds.length; i++) {
    await db.sequenceEmail.update({
      where: { id: orderedEmailIds[i] },
      data: { order: i },
    });
  }

  return NextResponse.json({ success: true, message: 'Sequence steps reordered successfully' });
}

export const POST = route('content:write', handlePOST);
export const PUT = route('content:write', handlePUT);
