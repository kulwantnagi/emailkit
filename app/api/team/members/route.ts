import { NextResponse } from 'next/server';
import { getTeamMembers, getPendingInvitations } from '@/lib/team';
import { route } from '@/lib/http/route';

export const GET = route('team:view', async (_req, _ctx, user) => {
  const [members, pendingInvitations] = await Promise.all([
    getTeamMembers(),
    getPendingInvitations(),
  ]);

  return NextResponse.json({
    success: true,
    data: { currentUser: user, members, pendingInvitations },
  });
});
