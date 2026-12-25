import { NextResponse } from 'next/server';
import { HttpError, route } from '@/lib/http/route';
import { confirmConnection, enforcePostmaster } from '@/lib/deliverability/postmaster';

export const dynamic = 'force-dynamic';

// Until an admin confirms the rate matches postmaster.google.com, the check only observes.
// Confirming acts on the figure on screen at once: over a limit, campaigns pause or sending stops.
// Same capability as connecting.
export const POST = route('campaigns:send', async () => {
  const now = new Date();
  if (!(await confirmConnection(now))) throw new HttpError(409, 'Nothing to confirm yet. Wait for the first read.');
  try {
    await enforcePostmaster(now);
  } catch (error) {
    // Confirmed all the same; lastActedDate stays unset, so the next 10-minute tick enforces it.
    console.error('Postmaster enforcement after confirm failed:', error instanceof Error ? error.message : 'unknown error');
  }
  return NextResponse.json({ success: true });
});
