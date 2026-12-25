import { db } from '@/lib/db';
import { raiseAlert } from './alerts';
import { LIMITS } from './limits';

// Blocklists are only visible here through the text of a bounce: Spamhaus refuses DNS lookups made
// through public resolvers, so EmailKit does not query any list itself.

/** Distinct recipient domains whose bounces named this list in the last window. */
export async function blocklistDomainsLastHour(list: string, now: Date): Promise<number> {
  const since = new Date(now.getTime() - LIMITS.BLOCKLIST.windowMinutes * 60_000);
  const rows = await db.emailLog.findMany({
    where: {
      bounceKind: `blocklist:${list}`,
      // A soft bounce has no bouncedAt, so it is dated by when the email was sent.
      OR: [{ bouncedAt: { gte: since } }, { bouncedAt: null, createdAt: { gte: since } }],
    },
    select: { toEmail: true },
  });
  return new Set(rows.map((r) => r.toEmail.slice(r.toEmail.lastIndexOf('@') + 1).toLowerCase())).size;
}

/** Alerts the admins, at most once a day per list, when enough domains say the server is on it. */
export async function checkBlocklist(list: string, now: Date = new Date()): Promise<void> {
  if ((await blocklistDomainsLastHour(list, now)) < LIMITS.BLOCKLIST.domains) return;
  const key = `blocklist:${list}:${now.toISOString().slice(0, 10)}`;
  // raiseAlert would reopen and email again an alert an admin dismissed earlier today.
  if (await db.deliverabilityAlert.findUnique({ where: { key } })) return;
  await raiseAlert(
    'blocklist',
    key,
    `Receiving servers say your sending server is listed on ${list}. Check your provider's dashboard; with Amazon SES, open a support case.`,
    { now }
  );
}
