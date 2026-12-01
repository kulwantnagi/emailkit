/**
 * Cloudflare entry point: the OpenNext worker plus a cron handler.
 *
 * Workers have no long-running process, so the in-process scheduler
 * (instrumentation-node.ts) never fires there. The cron trigger in wrangler.jsonc
 * calls this every minute, and it runs the same /api/cron/tick endpoint an external
 * cron would, authenticated with the CRON_SECRET worker secret.
 */
import handler from './.open-next/worker.js';

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from './.open-next/worker.js';

export default {
  fetch: (request, env, ctx) => handler.fetch(request, env, ctx),

  async scheduled(_controller, env, ctx) {
    if (!env.CRON_SECRET) {
      console.error('Scheduled tick skipped: the CRON_SECRET worker secret is not set.');
      return;
    }
    const baseUrl = (env.NEXT_PUBLIC_APP_URL || 'https://emailkit.online').replace(/\/+$/, '');
    const request = new Request(`${baseUrl}/api/cron/tick`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.CRON_SECRET}` },
    });
    const response = await handler.fetch(request, env, ctx);
    if (!response.ok) {
      console.error(`Scheduled tick failed with ${response.status}: ${await response.text()}`);
    }
  },
};
