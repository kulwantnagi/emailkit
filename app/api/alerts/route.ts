import { NextResponse, type NextRequest } from 'next/server';
import { can } from '@/lib/auth/roles';
import { db } from '@/lib/db';
import { HttpError, route, type RouteUser } from '@/lib/http/route';

export const dynamic = 'force-dynamic';

async function handleGET(_req: NextRequest, _ctx: unknown, user: RouteUser) {
  const alerts = await db.deliverabilityAlert.findMany({
    where: { resolvedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { id: true, kind: true, key: true, message: true, createdAt: true },
  });
  // canDismiss tells the banner whether to show Dismiss; the POST route still enforces it.
  return NextResponse.json({ success: true, data: { alerts, canDismiss: can(user.role, 'campaigns:send') } });
}

// Dismissing is the same level of trust as lifting the sending stop: admins and super admins.
export const GET = route('read', handleGET);
export const POST = route('campaigns:send', async (req) => {
  const body = await req.json().catch(() => null);
  const id = body && typeof body.id === 'string' ? body.id : '';
  if (!id) throw new HttpError(400, 'An alert id is required.');
  await db.deliverabilityAlert.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: new Date() } });
  return NextResponse.json({ success: true });
});
