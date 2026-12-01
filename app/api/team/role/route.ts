import { NextRequest, NextResponse } from 'next/server';
import { updateMemberRole } from '@/lib/team';
import { normalizeRole } from '@/lib/auth/roles';
import { route, HttpError } from '@/lib/http/route';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { clientAddress } from '@/lib/http/rate-limit';

export const POST = route('team:manage', async (req: NextRequest, _ctx, user) => {
  const { userId, role } = await req.json();
  if (!userId || !role) throw new HttpError(400, 'User ID and Role are required.');

  const normalized = normalizeRole(role);
  const result = await updateMemberRole(userId, normalized, user.email);
  if (!result.success) throw new HttpError(400, result.error || 'Failed to update role');

  logAuditEvent({
    action: 'USER_ROLE_CHANGED',
    actorId: user.id,
    actorEmail: user.email,
    target: userId,
    details: { newRole: normalized },
    ip: clientAddress(req.headers),
  });

  return NextResponse.json({ success: true });
});
