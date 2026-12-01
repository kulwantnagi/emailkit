import { NextRequest, NextResponse } from 'next/server';
import { createTeamInvitation } from '@/lib/team';
import { normalizeRole } from '@/lib/auth/roles';
import { route, HttpError } from '@/lib/http/route';

export const POST = route('team:manage', async (req: NextRequest, _ctx, user) => {
  const { email, name, role } = await req.json();
  if (!email || typeof email !== 'string') {
    throw new HttpError(400, 'Please provide a valid email address.');
  }

  const result = await createTeamInvitation({
    email,
    name,
    role: normalizeRole(role),
    inviterId: user.id,
    inviterEmail: user.email,
  });
  if (!result.success) throw new HttpError(400, result.error || 'Failed to create invitation');

  return NextResponse.json({
    success: true,
    data: {
      invitation: result.invitation,
      inviteUrl: result.inviteUrl,
      emailSent: result.emailSent,
    },
  });
});
