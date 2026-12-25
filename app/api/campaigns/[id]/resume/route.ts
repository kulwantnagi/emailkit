import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { HttpError, route } from '@/lib/http/route';
import { resolveAlert } from '@/lib/deliverability/alerts';
import { isPostmasterPause, resolvePostmasterAlertsIfClear } from '@/lib/deliverability/campaign-guard';

/**
 * Carries on with a campaign that was paused for its bounce, complaint or unsubscribe rate, or for the
 * Gmail spam rate. Only emails sent from now on count towards the next pause. The lock is left alone:
 * a batch that is still running keeps it, and a stale one expires by itself.
 */
async function handlePOST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const before = await db.broadcast.findUnique({
    where: { id },
    select: { status: true, pausedReason: true, pausedForPostmasterDate: true },
  });
  const resumed = await db.broadcast.updateMany({
    where: { id, status: 'PAUSED' },
    data: { status: 'SENDING', pauseOverrideAt: new Date(), pausedReason: null },
  });
  if (resumed.count === 0) {
    throw new HttpError(409, 'This campaign is not paused or was not found.');
  }
  await resolveAlert(`campaign_paused:${id}`);
  // The Postmaster banner goes once the last campaign paused for a Gmail figure is resumed.
  if (before && isPostmasterPause(before)) await resolvePostmasterAlertsIfClear();
  return NextResponse.json({ success: true });
}

export const POST = route('campaigns:send', handlePOST);
