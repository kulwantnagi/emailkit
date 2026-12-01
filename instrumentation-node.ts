import { runScheduledWork } from '@/lib/scheduling/tick';

/**
 * Runs the scheduler inside the Node server (`next start`), so sequence drips and
 * workflow delays progress without an external cron.
 * On by default in production only, so a dev server pointed at a real database doesn't send mail.
 * SCHEDULER_INTERVAL_SECONDS overrides it (0 = off, e.g. when /api/cron/tick is driven externally).
 */
const fallback = process.env.NODE_ENV === 'production' ? 60 : 0;
const seconds = Number(process.env.SCHEDULER_INTERVAL_SECONDS ?? fallback);

if (Number.isFinite(seconds) && seconds > 0) {
  let running = false;
  setInterval(async () => {
    if (running) return; // previous tick still sending
    running = true;
    try {
      await runScheduledWork();
    } catch (err) {
      console.error('Scheduler tick failed:', err);
    } finally {
      running = false;
    }
  }, seconds * 1000).unref?.();
}
