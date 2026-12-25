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
  // The instance-wide rate check runs every ten minutes. It must never break the tick.
  if (now.getMinutes() % 10 === 0) {
    try {
      const { evaluateSendingStop } = await import('@/lib/deliverability/sending-stop');
      await evaluateSendingStop(now);
    } catch (error) {
      console.error('Sending stop check failed:', error);
    }
  }
  // Gmail's spam rate from Postmaster Tools, once a day: the check runs on ticks in UTC hour 06 and
  // returns at once when today's read is done (a missed 06:00 tick is caught up). Does nothing until
  // an admin connects it and GOOGLE_CLIENT_ID/SECRET are set. It must never break the tick.
  if (now.getUTCHours() === 6) {
    try {
      const { runPostmasterCheck } = await import('@/lib/deliverability/postmaster');
      await runPostmasterCheck(now);
    } catch (error) {
      console.error('Postmaster check failed:', error instanceof Error ? error.message : 'unknown error');
    }
  }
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
