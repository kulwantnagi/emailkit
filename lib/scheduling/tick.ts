import { processDueSequences } from '@/lib/sequences-processor';
import { resumeDueWorkflowRuns } from '@/lib/workflows/executor';
import { processDueCampaigns } from '@/lib/campaigns/queue';

/**
 * The single entry point for time-based work: sequence drips, paused workflow delays,
 * and scheduled or still-sending campaigns.
 * Called by the in-process scheduler (instrumentation.ts) and by /api/cron/tick.
 */
export async function runScheduledWork(now: Date = new Date()) {
  const sequences = await processDueSequences(now);
  const workflows = await resumeDueWorkflowRuns(now);
  const campaigns = await processDueCampaigns(now);
  // Once an hour is plenty for housekeeping.
  if (now.getMinutes() === 0) {
    const { pruneRateLimits } = await import('@/lib/http/rate-limit');
    await pruneRateLimits(now);
    try {
      const { pruneOldSendLogs } = await import('@/lib/email/retention');
      await pruneOldSendLogs(now);
    } catch (error) {
      console.error('Could not prune old send logs:', error);
    }
  }
  return { at: now.toISOString(), sequences, workflows, campaigns };
}
