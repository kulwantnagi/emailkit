import { db } from '@/lib/db';
import { checkCampaignHealthQuietly } from '@/lib/deliverability/campaign-guard';

/**
 * Unsubscribes an address. When the link says which email it came from (and that
 * email really went to this address), the unsubscribe is counted against it, so a
 * campaign report can show how many people it drove away.
 */
export async function unsubscribeAddress(email: string, opts: { trackingId?: string | null } = {}): Promise<void> {
  const changed = await db.contact.updateMany({
    where: { email, status: { not: 'UNSUBSCRIBED' } },
    data: { status: 'UNSUBSCRIBED', pendingFormId: null },
  });
  if (changed.count === 0 || !opts.trackingId) return;

  try {
    const claimed = await db.emailLog.updateMany({
      where: { id: opts.trackingId, toEmail: email, unsubscribedAt: null },
      data: { unsubscribedAt: new Date() },
    });
    if (claimed.count === 0) return;

    const log = await db.emailLog.findUnique({
      where: { id: opts.trackingId },
      select: { origin: true, originId: true },
    });
    if (log?.origin === 'CAMPAIGN' && log.originId) {
      const recipient = await db.broadcastRecipient.findUnique({
        where: { id: log.originId },
        select: { broadcastId: true },
      });
      if (recipient) {
        await db.broadcast.update({
          where: { id: recipient.broadcastId },
          data: { unsubscribedCount: { increment: 1 } },
        });
        await checkCampaignHealthQuietly(recipient.broadcastId);
      }
    }
  } catch (error) {
    console.error('Could not attribute the unsubscribe to an email:', error);
  }
}

export async function resubscribeAddress(email: string): Promise<boolean> {
  const { liftForOptIn } = await import('@/lib/contacts/suppression');
  if (!(await liftForOptIn(email))) return false;
  const changed = await db.contact.updateMany({
    where: { email, status: { in: ['UNSUBSCRIBED', 'DORMANT'] } },
    data: { status: 'SUBSCRIBED', lastChanceSentAt: null, formSignupAt: new Date() },
  });
  return changed.count > 0;
}
