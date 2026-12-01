import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handlePUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; emailId: string }> }
) {
  const { id: sequenceId, emailId } = await params;
  const body = await req.json();
  const { subject, previewText, htmlContent, delayDays, delayHours, status } = body;

  const updated = await db.sequenceEmail.update({
    where: { id: emailId },
    data: {
      ...(subject !== undefined ? { subject: subject.trim() } : {}),
      ...(previewText !== undefined ? { previewText: previewText?.trim() || null } : {}),
      ...(htmlContent !== undefined ? { htmlContent } : {}),
      ...(delayDays !== undefined ? { delayDays: parseInt(delayDays, 10) } : {}),
      ...(delayHours !== undefined ? { delayHours: parseInt(delayHours, 10) } : {}),
      ...(status !== undefined ? { status } : {}),
    },
  });

  return NextResponse.json({ success: true, data: updated });
}

async function handleDELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; emailId: string }> }
) {
  const { id: sequenceId, emailId } = await params;

  const emailToDelete = await db.sequenceEmail.findUnique({
    where: { id: emailId },
  });

  if (!emailToDelete) {
    return NextResponse.json({ success: false, error: 'Sequence email not found' }, { status: 404 });
  }

  await db.sequenceEmail.delete({
    where: { id: emailId },
  });

  // Re-index remaining emails
  const remaining = await db.sequenceEmail.findMany({
    where: { sequenceId },
    orderBy: { order: 'asc' },
  });

  for (let i = 0; i < remaining.length; i++) {
    if (remaining[i].order !== i) {
      await db.sequenceEmail.update({
        where: { id: remaining[i].id },
        data: { order: i },
      });
    }
  }

  return NextResponse.json({ success: true, message: 'Sequence step deleted and re-indexed' });
}

export const PUT = route('content:write', handlePUT);
export const DELETE = route('content:write', handleDELETE);
