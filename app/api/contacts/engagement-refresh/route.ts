import { NextResponse } from 'next/server';
import { refreshAllEngagementScores } from '@/lib/engagement';
import { route } from '@/lib/http/route';

async function handlePOST() {
  const result = await refreshAllEngagementScores();
  return NextResponse.json({
    success: true,
    message: `Refreshed engagement scores for ${result.updatedCount} contacts.`,
    updatedCount: result.updatedCount,
  });
}

export const POST = route('audience:write', handlePOST);
