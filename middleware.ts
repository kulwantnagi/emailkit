import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE_NAME, verifySessionToken } from '@/lib/auth/session';

// Pages that do not require a signed-in user
const PUBLIC_PAGE_PREFIXES = [
  '/auth',
  '/embed',
  '/unsubscribe',
  '/preferences',
  '/subscribed',
  '/kept',
  '/l/',
  '/favicon.png',
  '/favicon.ico',
  '/logo.png',
  '/mark.png',
  '/apple-touch-icon.png',
];

// API routes reachable without a session. Each one is also declared with
// route.public / route.machine / { orMachine } in lib/http/route.ts, which
// does the real check; this list is only the backstop, so a route missing
// from it fails closed with a 401.
const PUBLIC_API = [
  /^\/api\/auth(\/|$)/,
  /^\/api\/team\/invite\/verify$/,
  /^\/api\/track\//,
  /^\/api\/webhooks\//,
  /^\/api\/unsubscribe(\/feedback)?$/,
  /^\/api\/preferences$/,
  /^\/api\/confirm$/,
  /^\/api\/keep$/,
  /^\/api\/forms\/[^/]+\/submit$/,
  /^\/api\/automations\/webhook\//,
  /^\/api\/cron\//,
  /^\/api\/sequences\/process$/,
  /^\/api\/health$/,
  /^\/api\/brand\/(logo|favicon)$/,
];

async function hasValidSession(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return false;
  const payload = await verifySessionToken(token);
  return Boolean(payload?.userId);
}

function withSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  return response;
}

export default async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith('/api/')) {
    if (PUBLIC_API.some((pattern) => pattern.test(pathname)) || (await hasValidSession(request))) {
      return withSecurityHeaders(NextResponse.next());
    }
    // JSON 401, never a redirect to the HTML login page (that breaks client fetch())
    return withSecurityHeaders(
      NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    );
  }

  if (PUBLIC_PAGE_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return withSecurityHeaders(NextResponse.next());
  }

  if (!(await hasValidSession(request))) {
    const signInUrl = new URL('/auth/sign-in', request.url);
    signInUrl.searchParams.set('callbackUrl', pathname);
    return withSecurityHeaders(NextResponse.redirect(signInUrl));
  }

  return withSecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
