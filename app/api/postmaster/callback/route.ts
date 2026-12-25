import { NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { APP_URL } from '@/lib/config/app';
import {
  exchangeCode,
  postmasterConfigured,
  postmasterRedirectUri,
  sanitizeError,
  saveConnection,
  sendingDomain,
  verifyState,
} from '@/lib/deliverability/postmaster';

export const dynamic = 'force-dynamic';

const back = (outcome: string) => NextResponse.redirect(`${APP_URL}/settings/delivery?postmaster=${outcome}`);

// route() checks the admin session first; then the signed state must belong to this same admin and be
// under 10 minutes old. Only then is the code exchanged. The token goes straight to the vault.
export const GET = route('campaigns:send', async (req, _ctx, user) => {
  const params = req.nextUrl.searchParams;
  if (!verifyState(params.get('state'), user.id)) return back('invalid_state');
  if (!postmasterConfigured()) return back('not_configured');
  const code = params.get('code');
  if (params.get('error') || !code) return back('denied');

  try {
    const domain = await sendingDomain();
    if (!domain) return back('no_domain');
    const { refreshToken } = await exchangeCode(code, postmasterRedirectUri(), fetch);
    await saveConnection(refreshToken, domain);
    return back('connected');
  } catch (err) {
    console.error('Postmaster connect failed:', sanitizeError(err instanceof Error ? err.message : 'unknown error'));
    return back('error');
  }
});
