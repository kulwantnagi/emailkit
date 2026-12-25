import { NextResponse } from 'next/server';
import { HttpError, route } from '@/lib/http/route';
import { confirmConnection } from '@/lib/deliverability/postmaster';

export const dynamic = 'force-dynamic';

// Until an admin confirms the rate matches postmaster.google.com, the check only observes.
// Same capability as connecting.
export const POST = route('campaigns:send', async () => {
  if (!(await confirmConnection())) throw new HttpError(409, 'Nothing to confirm yet. Wait for the first read.');
  return NextResponse.json({ success: true });
});
