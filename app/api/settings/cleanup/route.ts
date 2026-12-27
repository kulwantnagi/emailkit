import { NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { cleanupPreview } from '@/lib/deliverability/cleanup';

async function handleGET() {
  return NextResponse.json({ success: true, data: await cleanupPreview() });
}

export const GET = route('settings:manage', handleGET);
