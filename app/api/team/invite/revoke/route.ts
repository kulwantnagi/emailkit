import { NextRequest, NextResponse } from 'next/server';
import { revokeInvitation } from '@/lib/team';
import { route, HttpError } from '@/lib/http/route';

export const POST = route('team:manage', async (req: NextRequest) => {
  const { invitationId } = await req.json();
  if (!invitationId) throw new HttpError(400, 'Invitation ID is required');

  const result = await revokeInvitation(invitationId);
  if (!result.success) throw new HttpError(400, result.error || 'Failed to revoke invitation');

  return NextResponse.json({ success: true });
});
