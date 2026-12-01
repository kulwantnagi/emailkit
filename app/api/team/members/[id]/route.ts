import { NextRequest, NextResponse } from 'next/server';
import { removeTeamMember } from '@/lib/team';
import { route, HttpError } from '@/lib/http/route';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { clientAddress } from '@/lib/http/rate-limit';

export const DELETE = route(
  'team:manage',
  async (req: NextRequest, context: { params: Promise<{ id: string }> }, user) => {
    const { id } = await context.params;
    if (!id) throw new HttpError(400, 'Member ID is required');

    const result = await removeTeamMember(id, user.email);
    if (!result.success) throw new HttpError(400, result.error || 'Failed to remove member');

    logAuditEvent({
      action: 'USER_REMOVED',
      actorId: user.id,
      actorEmail: user.email,
      target: id,
      ip: clientAddress(req.headers),
    });

    return NextResponse.json({ success: true });
  }
);
