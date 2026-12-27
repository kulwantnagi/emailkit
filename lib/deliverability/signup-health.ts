import { db } from '@/lib/db';
import { APP_URL } from '@/lib/config/app';
import { getSuppression, isHardSuppression } from '@/lib/contacts/suppression';
import { raiseAlert, resolveAlert } from './alerts';
import { SIGNUP_LIMITS } from './limits';
import { classifyRejection, deferralScope } from './rejection';

/**
 * Health of each form's double opt-in confirmations (EmailLog origin 'OPT_IN', originId = form id).
 * Many bounces mean bots are typing addresses in: the form's confirmations are held until an admin
 * releases it. A very low confirm rate only raises an alert.
 */

const holdKey = (formId: string) => `signup_hold:${formId}`;
const rateKey = (formId: string) => `confirmation_rate:${formId}`;

/** Fewer emails than this cannot show a rate below the minimum without being all unconfirmed. */
const MIN_RATE_SAMPLE = Math.ceil(1 / SIGNUP_LIMITS.minConfirmRate);
// D1 allows about 100 bound parameters per query.
const BATCH = 80;

/** Holds the form's confirmations when too many of the latest ones bounced. True while it is held. */
export async function checkSignupBounces(formId: string): Promise<boolean> {
  const form = await db.form.findUnique({
    where: { id: formId },
    select: { name: true, emailsHeldAt: true, emailsReleasedAt: true },
  });
  if (!form) return false;
  if (form.emailsHeldAt) return true;

  const logs = await db.emailLog.findMany({
    where: {
      origin: 'OPT_IN',
      originId: formId,
      status: { not: 'FAILED' },
      // Bounces from before the last release were already looked at by a person.
      ...(form.emailsReleasedAt ? { createdAt: { gt: form.emailsReleasedAt } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: SIGNUP_LIMITS.lookback,
    select: { status: true, refusedAt: true },
  });
  // Bounced mailboxes only: a refusal is about our sending server and a complaint is from a real one.
  const bounced = logs.filter((l) => l.status === 'BOUNCED' && !l.refusedAt).length;
  if (bounced < SIGNUP_LIMITS.minBounced || bounced / logs.length <= SIGNUP_LIMITS.bounceShare) return false;

  const reason = `${bounced} of the last ${logs.length} confirmation emails bounced.`;
  const claimed = await db.form.updateMany({
    where: { id: formId, emailsHeldAt: null },
    data: { emailsHeldAt: new Date(), emailsHeldReason: reason },
  });
  if (claimed.count > 0) {
    await raiseAlert('signup_hold', holdKey(formId), `Confirmation emails for the form "${form.name}" are on hold: ${reason}`);
  }
  return true;
}

/** Lifts the hold. The held confirmations go out from the next tick. */
export async function releaseForm(formId: string): Promise<void> {
  await db.form.updateMany({
    where: { id: formId, emailsHeldAt: { not: null } },
    data: { emailsHeldAt: null, emailsHeldReason: null, emailsReleasedAt: new Date() },
  });
  await resolveAlert(holdKey(formId));
}

/** Sends confirmations that were held, for forms no longer on hold. Returns how many were sent. */
export async function sendHeldConfirmations(): Promise<number> {
  const onHold = await db.form.findMany({ where: { emailsHeldAt: { not: null } }, select: { id: true } });
  const waiting = await db.contact.findMany({
    where: {
      optInHeldAt: { not: null },
      OR: [{ pendingFormId: null }, { pendingFormId: { notIn: onHold.map((f) => f.id) } }],
    },
    orderBy: { optInHeldAt: 'asc' },
    take: SIGNUP_LIMITS.releaseBatch,
    select: { id: true, email: true, firstName: true, status: true, pendingFormId: true, optInHeldAt: true, optInHeldAttempts: true, optInHeldDeferrals: true },
  });
  if (waiting.length === 0) return 0;

  const { sendConfirmation } = await import('@/lib/contacts/opt-in');
  let sent = 0;
  // For an email that definitely did not go out: it is marked again and will be retried.
  // A new date puts it at the back of the queue.
  const keep = (id: string, data: { optInHeldAt: Date | null; optInHeldAttempts?: number; optInHeldDeferrals?: number }) =>
    db.contact.updateMany({ where: { id }, data });
  for (const contact of waiting) {
    // The mark is cleared before sending, so a second tick or a crash can never send it twice.
    const claimed = await db.contact.updateMany({
      where: { id: contact.id, optInHeldAt: { not: null } },
      data: { optInHeldAt: null },
    });
    if (claimed.count === 0 || contact.status !== 'PENDING' || !contact.pendingFormId) continue;

    try {
      const form = await db.form.findUnique({ where: { id: contact.pendingFormId } });
      if (!form || isHardSuppression((await getSuppression(contact.email))?.reason)) continue;
      const result = await sendConfirmation(contact, form, APP_URL);
      if (result.ok) sent++;
      else if (result.retryable) {
        // The provider turned it away (throttled): it did not go out, so try again next tick.
        await keep(contact.id, { optInHeldAt: contact.optInHeldAt });
        break;
      } else if (result.notSent) {
        const kind = classifyRejection(result, contact.email);
        if (kind === 'recipient') {
          // This address will never take it: leave the mark cleared and carry on.
          console.error('Held confirmation rejected for its recipient, not retrying:', contact.id, result.error);
          continue;
        }
        if (kind === 'temporary' && deferralScope(result, contact.email) === 'recipient') {
          // Greylisted, mailbox full: this address only. Behind the others, and carry on with the batch.
          const deferrals = contact.optInHeldDeferrals + 1;
          if (deferrals >= SIGNUP_LIMITS.heldTemporaryAttempts) {
            console.error('Held confirmation deferred too often, not retrying:', contact.id, result.error);
            await keep(contact.id, { optInHeldAt: null, optInHeldDeferrals: deferrals });
          } else {
            await keep(contact.id, { optInHeldAt: new Date(), optInHeldDeferrals: deferrals });
          }
          continue;
        }
        // Our account, a throttled connection, or a reply that does not say: stop here (one try a tick). To the
        // back of the queue, and only an unexplained rejection counts towards giving up.
        const attempts = contact.optInHeldAttempts + (kind === 'unknown' ? 1 : 0);
        if (attempts >= SIGNUP_LIMITS.maxHeldAttempts) {
          console.error('Held confirmation rejected too often, not retrying:', contact.id, result.error);
          await keep(contact.id, { optInHeldAt: null, optInHeldAttempts: attempts });
        } else {
          await keep(contact.id, { optInHeldAt: new Date(), optInHeldAttempts: attempts });
        }
        break;
      }
      // Anything else (timeout, server error) may have gone out, so it counts as sent.
    } catch (error) {
      // The send itself never throws, so this failed before it.
      console.error('Held confirmation failed:', contact.id, error);
      await keep(contact.id, { optInHeldAt: new Date() });
      break;
    }
  }
  return sent;
}

/** Alerts for forms where almost nobody confirms. */
export async function checkConfirmationRates(now: Date = new Date()): Promise<void> {
  const before = new Date(now.getTime() - SIGNUP_LIMITS.confirmMinAgeHours * 60 * 60 * 1000);
  const forms = await db.form.findMany({ where: { doubleOptIn: true }, select: { id: true, name: true } });
  for (const form of forms) {
    const logs = await db.emailLog.findMany({
      where: { origin: 'OPT_IN', originId: form.id, status: { not: 'FAILED' }, createdAt: { lt: before } },
      orderBy: { createdAt: 'desc' },
      take: SIGNUP_LIMITS.confirmLookback,
      select: { toEmail: true },
    });
    if (logs.length < MIN_RATE_SAMPLE) continue;

    const emails = [...new Set(logs.map((l) => l.toEmail))];
    const confirmed = new Set<string>();
    for (let i = 0; i < emails.length; i += BATCH) {
      const contacts = await db.contact.findMany({
        where: { email: { in: emails.slice(i, i + BATCH) } },
        select: { email: true, status: true, customFields: true },
      });
      for (const c of contacts) {
        // confirmedAt is written by confirmOptIn and survives a later unsubscribe.
        if (c.status === 'SUBSCRIBED' || (c.customFields as any)?.dpdpaConsent?.confirmedAt) confirmed.add(c.email);
      }
    }

    const count = logs.filter((l) => confirmed.has(l.toEmail)).length;
    if (count / logs.length < SIGNUP_LIMITS.minConfirmRate) {
      await raiseAlert(
        'confirmation_rate',
        rateKey(form.id),
        `Only ${count} of ${logs.length} people confirmed their signup on the form "${form.name}". Check it for bot signups.`
      );
    } else {
      await resolveAlert(rateKey(form.id));
    }
  }
}
