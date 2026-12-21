import { NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { getHealthSummary } from '@/lib/dashboard/health';

export const dynamic = 'force-dynamic';

async function handleGET() {
  return NextResponse.json({ success: true, data: await getHealthSummary(30) });
}

export const GET = route('read', handleGET);
