import { NextResponse } from 'next/server';
import { runScheduledWork } from '@/lib/scheduling/tick';
import { route } from '@/lib/http/route';

// For an external cron (e.g. every minute). Requires CRON_SECRET, sent as a Bearer token.
// Without it the endpoint stays closed; the in-process scheduler (instrumentation-node.ts) covers that case.
const tick = route.machine(async () => {
  const data = await runScheduledWork();
  return NextResponse.json({ success: true, data });
});

export const POST = tick;
export const GET = tick;
