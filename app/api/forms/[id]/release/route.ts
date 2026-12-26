import { NextRequest, NextResponse } from 'next/server';
import { route } from '@/lib/http/route';
import { releaseForm } from '@/lib/deliverability/signup-health';

async function handlePOST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await releaseForm(id);
  return NextResponse.json({ success: true });
}

// Releasing sends the held emails: the same level of trust as sending a campaign (admins and up).
export const POST = route('campaigns:send', handlePOST);
