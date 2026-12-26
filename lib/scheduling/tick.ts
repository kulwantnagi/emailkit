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
  // List cleanup: once a day from 03:00 UTC, a batch per tick. Must never break the tick.
  try {
    const { runDailyCleanup } = await import('@/lib/deliverability/cleanup');
    await runDailyCleanup(now);
  } catch (error) {
    console.error('List cleanup failed:', error);
  }
  // Confirmations held while a form was paused, a batch per tick. Must never break the tick.
  try {
    const { sendHeldConfirmations } = await import('@/lib/deliverability/signup-health');
    await sendHeldConfirmations();
  } catch (error) {
    console.error('Held confirmations failed:', error);
  }
  // The instance-wide rate check runs every ten minutes. It must never break the tick.
  const tenMinute = now.getMinutes() % 10 === 0;
  if (tenMinute) {
    try {
      const { evaluateSendingStop } = await import('@/lib/deliverability/sending-stop');
      await evaluateSendingStop(now);
    } catch (error) {
      console.error('Sending stop check failed:', error);
    }
  }
  // Gmail's spam rate from Postmaster Tools. Google is read once a day: the check runs on ticks in UTC
  // hour 06 and returns at once when today's read is done (a missed 06:00 tick is caught up), and it
  // enforces the figure it read. On every other 10-minute tick only the stored figure is enforced, with
  // no Google call, so a block held back by another stop acts soon after that stop is lifted.
  // Does nothing until an admin connects and confirms it. It must never break the tick.
  if (now.getUTCHours() === 6) {
    try {
      const { runPostmasterCheck } = await import('@/lib/deliverability/postmaster');
      await runPostmasterCheck(now);
    } catch (error) {
      console.error('Postmaster check failed:', error instanceof Error ? error.message : 'unknown error');
    }
  } else if (tenMinute) {
    try {
      const { enforcePostmaster } = await import('@/lib/deliverability/postmaster');
      await enforcePostmaster(now);
    } catch (error) {
      console.error('Postmaster enforcement failed:', error instanceof Error ? error.message : 'unknown error');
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
    try {
      const { checkConfirmationRates } = await import('@/lib/deliverability/signup-health');
      await checkConfirmationRates(now);
    } catch (error) {
      console.error('Confirmation rate check failed:', error);
    }
  }
  // Full mailboxes once a day; domains that lost their mail server on Sundays. Last, so their many queries and lookups
  // cannot use up a Worker's allowance before the steps above. Must never break the tick.
  try {
    const { runDailySweep } = await import('@/lib/deliverability/dead-mailboxes');
    await runDailySweep(now);
  } catch (error) {
    console.error('Full mailbox sweep failed:', error);
  }
  try {
    const { runWeeklyRecheck } = await import('@/lib/deliverability/dead-mailboxes');
    await runWeeklyRecheck(now);
  } catch (error) {
    console.error('Domain recheck failed:', error);
  }
  return { at: now.toISOString(), sequences, workflows, campaigns };
}
