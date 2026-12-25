import { NextResponse, type NextRequest } from 'next/server';
import { can } from '@/lib/auth/roles';
import { route, type RouteUser } from '@/lib/http/route';
import { clientAddress } from '@/lib/http/rate-limit';
import { liftSendingStop, sendingStopped } from '@/lib/deliverability/sending-stop';

export const dynamic = 'force-dynamic';

async function handleGET(_req: NextRequest, _ctx: unknown, user: RouteUser) {
  // canLift tells the page whether to show the Lift button; the DELETE route still enforces it.
  return NextResponse.json({
    success: true,
    data: { ...(await sendingStopped()), canLift: can(user.role, 'campaigns:send') },
  });
}

// Lifting is the same level of trust as sending a campaign: admins and super admins.
export const GET = route('read', handleGET);
export const DELETE = route('campaigns:send', async (req, _ctx, user) => {
  await liftSendingStop(user.id, user.email, clientAddress(req.headers));
  return NextResponse.json({ success: true });
});
