import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { HttpError, route } from '@/lib/http/route';

/** Stops a scheduled campaign, one that is still sending, or one that is paused. Emails already sent stay sent. */
async function handlePOST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cancelled = await db.broadcast.updateMany({
    where: { id, status: { in: ['SCHEDULED', 'SENDING', 'PAUSED'] } },
    data: { status: 'CANCELLED', lockedUntil: null },
  });
  if (cancelled.count === 0) {
    throw new HttpError(409, 'This campaign has already finished or was not found.');
  }
  return NextResponse.json({ success: true });
}

export const POST = route('campaigns:send', handlePOST);
