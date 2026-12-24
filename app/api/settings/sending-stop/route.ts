import { NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { clientAddress } from '@/lib/http/rate-limit';
import { liftSendingStop, sendingStopped } from '@/lib/deliverability/sending-stop';

export const dynamic = 'force-dynamic';

async function handleGET() {
  return NextResponse.json({ success: true, data: await sendingStopped() });
}

// Lifting is the same level of trust as sending a campaign: admins and super admins.
export const GET = route('read', handleGET);
export const DELETE = route('campaigns:send', async (req, _ctx, user) => {
  await liftSendingStop(user.id, user.email, clientAddress(req.headers));
  return NextResponse.json({ success: true });
});
