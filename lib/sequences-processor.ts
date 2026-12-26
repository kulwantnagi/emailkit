import { db } from '@/lib/db';
import { SENDABLE_CONTACT } from '@/lib/segments/audience';
import { openOutbox, recipientFromContact, type Outbox } from '@/lib/email/outbound';
import { dispatchAutomationEvent } from '@/lib/rules-engine';
import { sequenceStepDueAt } from '@/lib/scheduling/delay';
import { sendingStopped } from '@/lib/deliverability/sending-stop';

// While one run is sending to a subscriber, others see it as not yet due.
const CLAIM_LEASE_MS = 10 * 60 * 1000;

export async function processDueSequences(now: Date = new Date()) {
  // While sending is stopped subscribers stay due and carry on after the stop is lifted.
  if ((await sendingStopped()).stopped) return { processed: 0, successful: 0, failed: 0 };

  // Find due sequence subscribers
  const dueSubscribers = await db.sequenceSubscriber.findMany({
    where: {
      status: 'ACTIVE',
      nextSendAt: { lte: now },
      sequence: { status: 'ACTIVE' },
      contact: SENDABLE_CONTACT,
    },
    include: {
      contact: true,
      sequence: {
        include: {
          emails: {
            orderBy: { order: 'asc' },
          },
        },
      },
    },
    take: 50, // Batch limit per cycle
  });

  let processed = 0;
  let successful = 0;
  let failed = 0;
  let outbox: Outbox | undefined;

  for (const sub of dueSubscribers) {
    const claimed = await db.sequenceSubscriber.updateMany({
      where: { id: sub.id, status: 'ACTIVE', nextSendAt: sub.nextSendAt },
      data: { nextSendAt: new Date(now.getTime() + CLAIM_LEASE_MS) },
    });
    if (claimed.count === 0) continue; // another run took it

    processed++;
    const { contact, sequence } = sub;
    const emails = sequence.emails;

    if (!emails || emails.length === 0 || sub.currentStep >= emails.length) {
      // Mark as completed
      await db.sequenceSubscriber.update({
        where: { id: sub.id },
        data: {
          status: 'COMPLETED',
          nextSendAt: null,
        },
      });
      await dispatchAutomationEvent({
        type: 'SEQUENCE_COMPLETED',
        contactId: contact.id,
        sequenceId: sequence.id,
      });
      continue;
    }

    const currentEmail = emails[sub.currentStep];

    // If step is inactive/draft, skip or advance
    if (currentEmail.status !== 'ACTIVE') {
      const nextStep = sub.currentStep + 1;
      const hasMore = nextStep < emails.length;
      const nextEmail = hasMore ? emails[nextStep] : null;

      await db.sequenceSubscriber.update({
        where: { id: sub.id },
        data: {
          currentStep: nextStep,
          status: hasMore ? 'ACTIVE' : 'COMPLETED',
          nextSendAt: hasMore ? sequenceStepDueAt(nextEmail, now) : null,
        },
      });
      continue;
    }

    outbox ??= await openOutbox();
    const sendRes = await outbox.deliver(
      recipientFromContact(contact),
      { subject: currentEmail.subject, html: currentEmail.htmlContent, previewText: currentEmail.previewText },
      { kind: 'SEQUENCE', sequenceEmailId: currentEmail.id, sequenceId: sequence.id }
    );

    if (sendRes.ok) {
      successful++;
      // Increment sent count
      await db.sequenceEmail.update({
        where: { id: currentEmail.id },
        data: { sentCount: { increment: 1 } },
      });

      const nextStep = sub.currentStep + 1;
      const hasMore = nextStep < emails.length;
      const nextEmail = hasMore ? emails[nextStep] : null;

      await db.sequenceSubscriber.update({
        where: { id: sub.id },
        data: {
          currentStep: nextStep,
          status: hasMore ? 'ACTIVE' : 'COMPLETED',
          nextSendAt: hasMore ? sequenceStepDueAt(nextEmail, now) : null,
        },
      });

      if (!hasMore) {
        await dispatchAutomationEvent({
          type: 'SEQUENCE_COMPLETED',
          contactId: contact.id,
          sequenceId: sequence.id,
        });
      }
    } else {
      failed++;
      console.error(`Failed to send sequence email ${currentEmail.id} to ${contact.email}:`, sendRes.error);
      // Reschedule retry in 1 hour
      await db.sequenceSubscriber.update({
        where: { id: sub.id },
        data: { nextSendAt: new Date(now.getTime() + 60 * 60 * 1000) },
      });
    }
  }

  return { processed, successful, failed };
}
