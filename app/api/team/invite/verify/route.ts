import { NextRequest, NextResponse } from 'next/server';
import { getInvitationByToken } from '@/lib/team';
import { ROLES } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';

async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');

  if (!token) {
    return NextResponse.json(
      { success: false, error: 'Invitation token is missing.' },
      { status: 400 }
    );
  }

  const result = await getInvitationByToken(token);

  if (!result.valid || !result.invitation) {
    return NextResponse.json({ success: false, error: result.error }, { status: 400 });
  }

  const roleDef = ROLES[result.invitation.role];

  return NextResponse.json({
    success: true,
    data: {
      email: result.invitation.email,
      name: result.invitation.name,
      role: result.invitation.role,
      roleName: roleDef?.name || result.invitation.role,
      roleDesc: roleDef?.shortDesc || '',
      inviterEmail: result.invitation.inviterEmail,
      expiresAt: result.invitation.expiresAt,
    },
  });
}

export const GET = route.public(handleGET);
