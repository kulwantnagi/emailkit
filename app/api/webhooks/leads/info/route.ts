import { NextResponse } from 'next/server';
import { APP_URL } from '@/lib/config/app';
import { leadsWebhookToken } from '@/lib/email/links';
import { route } from '@/lib/http/route';

async function handleGET() {
  let token = '';
  try {
    token = leadsWebhookToken();
  } catch {
    return NextResponse.json(
      { success: false, error: 'AUTH_SECRET is not configured on the server.' },
      { status: 503 }
    );
  }

  return NextResponse.json({
    success: true,
    appUrl: APP_URL,
    token,
    url: `${APP_URL}/api/webhooks/leads?token=${token}`,
  });
}

export const GET = route('audience:write', handleGET);
