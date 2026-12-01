import { NextRequest, NextResponse } from 'next/server';
import { resendInvitation } from '@/lib/team';
import { route, HttpError } from '@/lib/http/route';

export const POST = route('team:manage', async (req: NextRequest, _ctx, user) => {
  const { invitationId } = await req.json();
  if (!invitationId) throw new HttpError(400, 'Invitation ID is required');

  const result = await resendInvitation(invitationId, user.email);
  if (!result.success) throw new HttpError(400, result.error || 'Failed to resend invitation');

  return NextResponse.json({ success: true, inviteUrl: result.inviteUrl });
});
