import { db } from '@/lib/db';
import { getEmailSettings, createTransport, type Transport } from '@/lib/email/delivery';
import { applyMergeFields, type MergeContext } from '@/lib/messaging/merge-fields';
import { formatSenderAddress, renderForRecipient, type HeaderLogo } from '@/lib/email/render';
import { emailHeaderLogo, getBrand } from '@/lib/brand/brand';
import { oneClickUnsubscribeUrl, signUnsubscribeLinks, trackLinks } from '@/lib/email/links';
import { APP_URL } from '@/lib/config/app';
import { htmlToText } from '@/lib/email/plain-text';
import { feedbackId, listId } from '@/lib/deliverability/headers';
import { inboxProviderOf } from '@/lib/deliverability/inbox-provider';
import { isLikelyMachine, type EventSignal } from '@/lib/deliverability/machine';

export { renderForRecipient };

/**
 * Outbound Email module: the only way subscriber-facing mail leaves the app.
 * Owns personalization, the unsubscribe footer, open and click tracking and the EmailLog record,
 * so campaigns, sequences and workflows can't drift apart on any of them.
 */

export type DeliveryOrigin =
  | { kind: 'CAMPAIGN'; broadcastRecipientId: string; broadcastId: string }
  | { kind: 'SEQUENCE'; sequenceEmailId: string; sequenceId: string }
  | { kind: 'WORKFLOW'; workflowRunId: string; workflowId: string };

export interface OutboundRecipient extends MergeContext {
  contactId?: string | null;
}

export interface OutboundMessage {
  subject: string;
  html: string;
  /** Shown by inboxes beside the subject; hidden in the email. */
  previewText?: string | null;
  fromName?: string | null;
  fromEmail?: string | null;
}

export interface DeliveryResult {
  ok: boolean;
  provider: string;
  trackingId: string;
  subject: string;
  messageId?: string;
  error?: string;
  /** The provider throttled this send; it was not accepted and may be tried again. */
  retryable?: boolean;
  /** The email definitely did not go out. */
  notSent?: boolean;
}

/** Persistence for one delivery attempt. The trackingId it returns is what the open pixel reports. */
export interface DeliveryLog {
  open(entry: {
    toEmail: string;
    subject: string;
    contactId: string | null;
    origin: DeliveryOrigin;
  }): Promise<string>;
  close(trackingId: string, outcome: { ok: boolean; messageId?: string; error?: string }): Promise<void>;
}

export interface OutboxOptions {
  transport: Transport;
  log: DeliveryLog;
  baseUrl: string;
  trackOpens: boolean;
  trackClicks: boolean;
  /** Company name and postal address line added to the bottom of every email. */
  senderAddress?: string;
  /** Named in the List-Id header. */
  companyName?: string | null;
  /** The brand logo shown at the top of every email. */
  headerLogo?: HeaderLogo;
}

export interface Outbox {
  deliver(recipient: OutboundRecipient, message: OutboundMessage, origin: DeliveryOrigin): Promise<DeliveryResult>;
}

export function createOutbox(options: OutboxOptions): Outbox {
  return {
    async deliver(recipient, message, origin) {
      const rawSubject = applyMergeFields(message.subject, recipient);
      const trackingId = await options.log.open({
        toEmail: recipient.email,
        subject: rawSubject,
        contactId: recipient.contactId ?? null,
        origin,
      });

      // Links are rerouted on the author's template, before any subscriber data is merged in.
      const template = options.trackClicks
        ? { ...message, html: trackLinks(message.html, { baseUrl: options.baseUrl, trackingId }) }
        : message;
      const rendered = renderForRecipient(template, recipient, {
        trackingId,
        baseUrl: options.baseUrl,
        trackOpens: options.trackOpens,
        senderAddress: options.senderAddress,
        headerLogo: options.headerLogo,
      });
      const subject = rendered.subject;
      const html = signUnsubscribeLinks(rendered.html, {
        baseUrl: options.baseUrl,
        recipientEmail: recipient.email,
        trackingId,
        contactId: recipient.contactId,
      });

      // Lets Gmail, Yahoo and others show their own Unsubscribe button (RFC 8058).
      let headers: Record<string, string> | undefined;
      try {
        headers = {
          'List-Unsubscribe': `<${oneClickUnsubscribeUrl(options.baseUrl, recipient.email, trackingId)}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        };
      } catch (error) {
        console.error('Could not build the List-Unsubscribe header:', error);
      }
      try {
        headers = {
          ...headers,
          'Feedback-ID': feedbackId(origin, sourceId(origin), options.baseUrl),
          'List-Id': listId(options.companyName ?? null, options.baseUrl),
        };
      } catch (error) {
        console.error('Could not build the Feedback-ID and List-Id headers:', error);
      }

      const result = await options.transport.send({
        to: recipient.email,
        subject,
        html,
        text: htmlToText(html),
        fromName: message.fromName,
        fromEmail: message.fromEmail,
        headers,
      });

      await options.log.close(trackingId, result);
      return { ...result, trackingId, subject };
    },
  };
}

/** The campaign, sequence or workflow an email belongs to. */
function sourceId(origin: DeliveryOrigin): string {
  switch (origin.kind) {
    case 'CAMPAIGN':
      return origin.broadcastId;
    case 'SEQUENCE':
      return origin.sequenceId;
    case 'WORKFLOW':
      return origin.workflowId;
  }
}

function originId(origin: DeliveryOrigin): string {
  switch (origin.kind) {
    case 'CAMPAIGN':
      return origin.broadcastRecipientId;
    case 'SEQUENCE':
      return origin.sequenceEmailId;
    case 'WORKFLOW':
      return origin.workflowRunId;
  }
}

export const prismaDeliveryLog: DeliveryLog = {
  async open({ toEmail, subject, contactId, origin }) {
    const row = await db.emailLog.create({
      data: {
        toEmail,
        subject,
        status: 'PENDING',
        contactId,
        origin: origin.kind,
        originId: originId(origin),
        inboxProvider: inboxProviderOf(toEmail),
      },
      select: { id: true },
    });
    return row.id;
  },
  async close(trackingId, outcome) {
    try {
      await db.emailLog.update({
        where: { id: trackingId },
        data: {
          status: outcome.ok ? 'SENT' : 'FAILED',
          messageId: outcome.messageId ?? null,
          error: outcome.error ?? null,
        },
      });
    } catch (e) {
      console.error('Failed to write email log:', e);
    }
  },
};

/** Production outbox: provider settings are read once, so a whole batch reuses one transport. */
export async function openOutbox(): Promise<Outbox> {
  const [settings, brand] = await Promise.all([getEmailSettings(), getBrand()]);
  return createOutbox({
    transport: createTransport(settings),
    log: prismaDeliveryLog,
    baseUrl: APP_URL,
    trackOpens: settings.trackOpens !== false,
    trackClicks: settings.trackClicks !== false,
    companyName: settings.companyName,
    senderAddress: formatSenderAddress(settings.companyName, settings.companyAddress),
    headerLogo: emailHeaderLogo(APP_URL, brand, settings.companyName || settings.fromName || ''),
  });
}

/** Contact row → recipient. Accepts the Prisma Contact shape. */
export function recipientFromContact(contact: {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  customFields?: unknown;
}): OutboundRecipient {
  return {
    contactId: contact.id,
    email: contact.email,
    firstName: contact.firstName,
    lastName: contact.lastName,
    phone: contact.phone,
    customFields: (contact.customFields as Record<string, any>) || {},
  };
}

/**
 * Records an open reported by the tracking pixel. Handles new EmailLog ids and
 * legacy BroadcastRecipient ids from emails sent before this module existed.
 */
export async function recordOpen(trackingId: string, signal?: EventSignal): Promise<void> {
  const log = await db.emailLog.findUnique({
    where: { id: trackingId },
    select: { id: true, openedAt: true, machineOpenAt: true, origin: true, originId: true, contactId: true, createdAt: true, deliveredAt: true },
  });

  // A scanner or a fetch right after sending is not a reader: note it and count nothing.
  if (signal && isLikelyMachine({ userAgent: signal.userAgent, sentAt: log?.createdAt ?? new Date(0), deliveredAt: log?.deliveredAt ?? null, now: signal.now })) {
    if (log && !log.openedAt && !log.machineOpenAt) {
      await db.emailLog.update({ where: { id: log.id }, data: { machineOpenAt: new Date() } });
    }
    return;
  }

  let contactId: string | null = null;
  let broadcastRecipientId: string | null = null;

  if (log) {
    if (log.openedAt) return;
    await db.emailLog.update({ where: { id: log.id }, data: { openedAt: new Date() } });
    contactId = log.contactId;
    if (log.origin === 'CAMPAIGN') broadcastRecipientId = log.originId;
    if (log.origin === 'SEQUENCE' && log.originId) {
      await db.sequenceEmail.update({
        where: { id: log.originId },
        data: { openedCount: { increment: 1 } },
      });
    }
  } else {
    broadcastRecipientId = trackingId;
  }

  if (broadcastRecipientId) {
    const recipient = await db.broadcastRecipient.findUnique({
      where: { id: broadcastRecipientId },
      select: { id: true, broadcastId: true, openedAt: true, contactId: true, status: true },
    });
    if (recipient && !recipient.openedAt) {
      await db.broadcastRecipient.update({
        where: { id: recipient.id },
        // A click recorded earlier already outranks an open.
        data: { status: recipient.status === 'CLICKED' ? 'CLICKED' : 'OPENED', openedAt: new Date() },
      });
      await db.broadcast.update({
        where: { id: recipient.broadcastId },
        data: { openedCount: { increment: 1 } },
      });
      contactId = contactId ?? recipient.contactId;
    }
  }

  if (contactId) {
    const { touchContactEngagement, wakeContact } = await import('@/lib/engagement');
    await touchContactEngagement(contactId);
    await wakeContact(contactId);
  }
}

/**
 * Records the first click on a tracked link in an email. Later clicks on the same
 * email are not counted again, so click counts mean "people who clicked".
 */
export async function recordClick(trackingId: string, url?: string, signal?: EventSignal): Promise<void> {
  const log = await db.emailLog.findUnique({
    where: { id: trackingId },
    select: { id: true, openedAt: true, clickedAt: true, origin: true, originId: true, contactId: true, createdAt: true, deliveredAt: true },
  });
  if (!log) return;

  // A scanner clicking every link is kept apart: one flagged row, no counters, no engagement, no implied open.
  const machine = signal
    ? isLikelyMachine({ userAgent: signal.userAgent, sentAt: log.createdAt, deliveredAt: log.deliveredAt, now: signal.now })
    : false;

  // Every click is kept, with its link, for the per-link report.
  if (url) {
    try {
      let broadcastId: string | null = null;
      if (log.origin === 'CAMPAIGN' && log.originId) {
        const recipient = await db.broadcastRecipient.findUnique({
          where: { id: log.originId },
          select: { broadcastId: true },
        });
        broadcastId = recipient?.broadcastId ?? null;
      }
      await db.emailClick.create({
        data: {
          emailLogId: log.id,
          url: url.slice(0, 2000),
          broadcastId,
          sequenceEmailId: log.origin === 'SEQUENCE' ? log.originId : null,
          machine,
        },
      });
    } catch (error) {
      console.error('Could not store the click:', error);
    }
  }

  if (machine || log.clickedAt) return;

  // A click proves the email was opened, even when the reader's mail app blocks the open pixel.
  if (!log.openedAt) {
    try {
      await recordOpen(trackingId);
    } catch (error) {
      console.error('Could not record the open implied by a click:', error);
    }
  }

  // Claim the first click so two simultaneous requests can't both count it.
  const claimed = await db.emailLog.updateMany({
    where: { id: log.id, clickedAt: null },
    data: { clickedAt: new Date() },
  });
  if (claimed.count === 0) return;

  if (log.origin === 'CAMPAIGN' && log.originId) {
    const recipient = await db.broadcastRecipient.findUnique({
      where: { id: log.originId },
      select: { id: true, broadcastId: true, status: true },
    });
    // Link triggers (/l/…) may already have marked this recipient as clicked.
    if (recipient && recipient.status !== 'CLICKED') {
      await db.broadcastRecipient.update({ where: { id: recipient.id }, data: { status: 'CLICKED' } });
      await db.broadcast.update({
        where: { id: recipient.broadcastId },
        data: { clickedCount: { increment: 1 } },
      });
    }
  }

  if (log.origin === 'SEQUENCE' && log.originId) {
    await db.sequenceEmail.updateMany({
      where: { id: log.originId },
      data: { clickedCount: { increment: 1 } },
    });
  }

  if (log.contactId) {
    const { touchContactEngagement, wakeContact } = await import('@/lib/engagement');
    await touchContactEngagement(log.contactId);
    await wakeContact(log.contactId);
  }
}
