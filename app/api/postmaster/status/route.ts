import { NextResponse } from 'next/server';
import { can } from '@/lib/auth/roles';
import { route } from '@/lib/http/route';
import { postmasterStatus } from '@/lib/deliverability/postmaster';

export const dynamic = 'force-dynamic';

/** The Gmail spam rate card. Never includes the token. canConnect tells the page whether to show Connect. */
export const GET = route('read', async (_req, _ctx, user) =>
  NextResponse.json({ success: true, data: { ...(await postmasterStatus()), canConnect: can(user.role, 'campaigns:send') } })
);
