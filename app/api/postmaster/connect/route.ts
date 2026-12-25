import { NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { APP_URL } from '@/lib/config/app';
import { postmasterAuthUrl, postmasterConfigured, postmasterRedirectUri, signState } from '@/lib/deliverability/postmaster';

export const dynamic = 'force-dynamic';

// Connecting Postmaster Tools lets EmailKit pause campaigns and stop sending: the same trust as
// sending a campaign or lifting the stop (admins and super admins).
export const GET = route('campaigns:send', async (_req, _ctx, user) => {
  if (!postmasterConfigured()) {
    return NextResponse.redirect(`${APP_URL}/settings/delivery?postmaster=not_configured`);
  }
  return NextResponse.redirect(postmasterAuthUrl(signState(user.id), postmasterRedirectUri()));
});
