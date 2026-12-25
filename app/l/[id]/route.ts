import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { contactIntake } from '@/lib/contacts/intake';
import { APP_URL } from '@/lib/config/app';
import { isLikelyMachine } from '@/lib/deliverability/machine';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: triggerId } = await params;
    const { searchParams } = new URL(req.url);

    const contactIdentifier = searchParams.get('c'); // contact id or email
    const recipientId = searchParams.get('r'); // broadcast recipient id

    const trigger = await db.linkTrigger.findUnique({
      where: { id: triggerId },
    });

    if (!trigger) {
      return NextResponse.json({ error: 'Link trigger not found' }, { status: 404 });
    }

    // A scanner or preview fetch is sent on to the page like anyone else, but counts for nothing.
    // The timing rule needs the campaign email this recipient got; without it only the user agent decides.
    const sentLog = recipientId
      ? await db.emailLog.findFirst({
          where: { origin: 'CAMPAIGN', originId: recipientId },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true, deliveredAt: true },
        }).catch(() => null)
      : null;
    const machine = isLikelyMachine({
      userAgent: req.headers.get('user-agent'),
      sentAt: sentLog?.createdAt ?? new Date(0),
      deliveredAt: sentLog?.deliveredAt ?? null,
    });

    if (!machine) {
      // 1. Increment click count asynchronously
      await db.linkTrigger.update({
        where: { id: triggerId },
        data: { clickCount: { increment: 1 } },
      }).catch(console.error);

      // 2. Perform Tag action if contact identifier is present
      if (contactIdentifier && trigger.targetTagId) {
        try {
          const contact = await db.contact.findFirst({
            where: {
              OR: [
                { id: contactIdentifier },
                { email: contactIdentifier.toLowerCase().trim() },
              ],
            },
          });

          if (contact) {
            if (trigger.actionType === 'ADD_TAG') {
              await contactIntake.tag(contact.id, { id: trigger.targetTagId }, { kind: 'LINK' });
            } else if (trigger.actionType === 'REMOVE_TAG') {
              await contactIntake.untag(contact.id, trigger.targetTagId);
            }

            // Update engagement & trigger event rules
            const { touchContactEngagement } = await import('@/lib/engagement');
            await touchContactEngagement(contact.id);

            const { dispatchAutomationEvent } = await import('@/lib/rules-engine');
            await dispatchAutomationEvent({
              type: 'LINK_CLICKED',
              contactId: contact.id,
              linkTriggerId: trigger.id,
            });
          }
        } catch (err) {
          console.error('Error applying link trigger tag action:', err);
        }
      }

      // 3. Update Broadcast recipient click status if recipient ID is present
      if (recipientId) {
        try {
          const recipient = await db.broadcastRecipient.findUnique({
            where: { id: recipientId },
          });

          if (recipient) {
            await db.broadcastRecipient.update({
              where: { id: recipientId },
              data: { status: 'CLICKED' },
            });

            await db.broadcast.update({
              where: { id: recipient.broadcastId },
              data: { clickedCount: { increment: 1 } },
            });
          }
        } catch (err) {
          console.error('Error updating click status for recipient:', err);
        }
      }
    }

    // 4. Redirect to destination URL
    let target = trigger.targetUrl.trim();
    if (!target.startsWith('http://') && !target.startsWith('https://')) {
      target = `https://${target}`;
    }

    return NextResponse.redirect(target, { status: 302 });
  } catch (error: any) {
    console.error('Link trigger redirect error:', error);
    return NextResponse.redirect(APP_URL, { status: 302 });
  }
}
