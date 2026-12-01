import { NextResponse } from 'next/server';
import { processDueSequences } from '@/lib/sequences-processor';
import { route } from '@/lib/http/route';

// Called by the "Process now" button on the Sequences pages, or by a cron with CRON_SECRET.
const processSequences = route(
  'content:write',
  async () => {
    const result = await processDueSequences();
    return NextResponse.json({
      success: true,
      data: result,
      message: `Processed ${result.processed} sequence messages (${result.successful} sent, ${result.failed} failed)`,
    });
  },
  { orMachine: true }
);

export const POST = processSequences;
export const GET = processSequences;
