import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '@/lib/auth/server-session';
import { AUTH_COOKIE_NAME } from '@/lib/auth/session';
import { route } from '@/lib/http/route';

async function handleGET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const pathStr = Array.isArray(path) ? path.join('/') : '';

  if (pathStr === 'session') {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json({ user: null }, { status: 401 });
    }
    return NextResponse.json(session);
  }

  return NextResponse.json({ message: 'Auth endpoint' });
}

async function handlePOST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const pathStr = Array.isArray(path) ? path.join('/') : '';

  if (pathStr.includes('sign-up')) {
    return NextResponse.json(
      { error: 'Public registration is disabled. Team members can only join via an invitation sent by the Super Admin.' },
      { status: 403 }
    );
  }

  if (pathStr === 'sign-out' || pathStr === 'logout') {
    const response = NextResponse.json({ success: true });
    response.cookies.delete(AUTH_COOKIE_NAME);
    return response;
  }

  return NextResponse.json({ error: 'Endpoint not found' }, { status: 404 });
}

export const GET = route.public(handleGET);
export const POST = route.public(handlePOST);
