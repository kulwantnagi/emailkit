import type { Contact } from '@prisma/client';
import { db } from '@/lib/db';
import {
  AddressRejectedError,
  cachedMxLookup,
  checkAddress,
  validationFor,
  type AddressVerdict,
} from '@/lib/deliverability/address-check';

/**
 * Contact Intake module: the one place contacts are created, updated and tagged.
 * Every entry point (API, import, forms, webhooks, link clicks, workflows, rules)
 * goes through here, so subscribe/tag events fire the same way no matter the source.
 */

export type ContactEvent =
  | { type: 'CONTACT_SUBSCRIBED'; contactId: string }
  | { type: 'TAG_ADDED'; contactId: string; tagId: string }
  | { type: 'FORM_SUBMITTED'; contactId: string; formId: string };

export interface EventCause {
  /** Set when a workflow run caused the change, so that workflow isn't re-triggered by it. */
  workflowId?: string;
}

export type IntakeSource =
  | { kind: 'API' }
  | { kind: 'IMPORT' }
  | { kind: 'FORM'; formId: string }
  | { kind: 'WEBHOOK'; workflowId: string }
  | { kind: 'WORKFLOW'; workflowId: string }
  | { kind: 'RULE' }
  | { kind: 'LINK' };

export interface ContactInput {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  /** Explicit status from an admin. Overrides the source's resubscribe policy. */
  status?: string | null;
  customFields?: Record<string, any> | null;
  tagIds?: string[];
  tagNames?: string[];
}

export interface CaptureResult {
  contact: Contact;
  created: boolean;
  addedTagIds: string[];
}

type ContactFields = Pick<Contact, 'email' | 'firstName' | 'lastName' | 'phone' | 'status'> & {
  customFields: Record<string, any>;
  source?: string | null;
  emailValidation?: string;
  formSignupAt?: Date;
  lastChanceSentAt?: null;
  lastEngagedAt?: Date;
};

/** Persistence used by the module. Prisma in production, in-memory in tests. */
export interface IntakeStore {
  findContactByEmail(email: string): Promise<Contact | null>;
  findContactById(id: string): Promise<Contact | null>;
  createContact(data: ContactFields): Promise<Contact>;
  updateContact(id: string, data: Partial<ContactFields>): Promise<Contact>;
  findTagById(id: string): Promise<{ id: string } | null>;
  findOrCreateTagByName(name: string): Promise<{ id: string }>;
  /** Returns true when the tag was newly attached. */
  attachTag(contactId: string, tagId: string): Promise<boolean>;
  detachTag(contactId: string, tagId: string): Promise<boolean>;
  /** Why this address is on the suppression list, if it is. */
  findSuppression?(email: string): Promise<string | null>;
  /** Removes an address from the suppression list when its owner opts back in. */
  liftSuppression?(email: string): Promise<void>;
}

export interface CaptureOptions {
  /** For flows that have already checked the suppression list themselves (double opt-in). */
  ignoreSuppression?: boolean;
}

export type EmitContactEvent = (event: ContactEvent, cause: EventCause) => Promise<void>;

export type CheckAddress = (email: string) => Promise<AddressVerdict>;

export interface ContactIntake {
  capture(input: ContactInput, source: IntakeSource, opts?: CaptureOptions): Promise<CaptureResult>;
  tag(contactId: string, tag: { id: string } | { name: string }, source: IntakeSource): Promise<{ tagId: string; added: boolean } | null>;
  untag(contactId: string, tagId: string): Promise<boolean>;
}

export function normalizeEmail(email: unknown): string | null {
  const clean = String(email ?? '').toLowerCase().trim();
  return clean.includes('@') ? clean : null;
}

const blankToNull = (v: string | null | undefined) => (v && String(v).trim() ? String(v).trim() : null);

/** Forms are an explicit opt-in, so they bring unsubscribed contacts back. Other sources don't. */
const RESUBSCRIBES: Record<IntakeSource['kind'], boolean> = {
  API: false,
  IMPORT: false,
  FORM: true,
  WEBHOOK: false,
  WORKFLOW: false,
  RULE: false,
  LINK: false,
};

/** A person is there to fix the address, so a bad one is refused. Other sources keep the verdict. */
const REJECTS_INVALID: Record<IntakeSource['kind'], boolean> = {
  API: true,
  IMPORT: false,
  FORM: true,
  WEBHOOK: false,
  WORKFLOW: false,
  RULE: false,
  LINK: false,
};

/** Recorded on new contacts, so reports can say where people came from. */
const SOURCE_LABEL: Record<IntakeSource['kind'], string> = {
  API: 'Added manually',
  IMPORT: 'Import',
  FORM: 'Form',
  WEBHOOK: 'Webhook',
  WORKFLOW: 'Workflow',
  RULE: 'Automation',
  LINK: 'Link click',
};

function causeOf(source: IntakeSource): EventCause {
  return source.kind === 'WORKFLOW' || source.kind === 'WEBHOOK' ? { workflowId: source.workflowId } : {};
}

/** `check` runs on new addresses only; without it nothing is checked. */
export function createContactIntake(store: IntakeStore, emit: EmitContactEvent, check?: CheckAddress): ContactIntake {
  const intake: ContactIntake = {
    async capture(input, source, opts = {}) {
      const email = normalizeEmail(input.email);
      if (!email) throw new Error('A valid email address is required');

      const cause = causeOf(source);
      const existing = await store.findContactByEmail(email);
      let contact: Contact;
      let becameSubscribed: boolean;

      if (!existing) {
        const verdict = await check?.(email);
        if (verdict?.verdict === 'invalid' && REJECTS_INVALID[source.kind]) {
          throw new AddressRejectedError(verdict.reason, verdict.suggestion);
        }

        // A deleted contact who unsubscribed, bounced or complained must not come back
        // as subscribed. Only their own opt-in through a form lifts an unsubscribe.
        let forcedStatus: string | null = null;
        const suppressed = opts.ignoreSuppression ? null : await store.findSuppression?.(email);
        if (suppressed) {
          // Only the person's own earlier unsubscribe can be undone by signing up again.
          const hard = suppressed !== 'UNSUBSCRIBED';
          if (RESUBSCRIBES[source.kind] && !hard) {
            await store.liftSuppression?.(email);
          } else {
            forcedStatus = suppressed === 'BOUNCED' ? 'BOUNCED' : 'UNSUBSCRIBED';
          }
        }

        contact = await store.createContact({
          email,
          firstName: blankToNull(input.firstName),
          lastName: blankToNull(input.lastName),
          phone: blankToNull(input.phone),
          status: forcedStatus || input.status || 'SUBSCRIBED',
          customFields: input.customFields || {},
          source: SOURCE_LABEL[source.kind],
          ...(source.kind === 'FORM' ? { formSignupAt: new Date() } : {}),
          ...(verdict ? { emailValidation: validationFor(verdict) } : {}),
        });
        becameSubscribed = contact.status === 'SUBSCRIBED';
      } else {
        // A form brings back someone who unsubscribed, went dormant or never confirmed, but not a bounced address.
        const resubscribe = RESUBSCRIBES[source.kind] && existing.status !== 'BOUNCED';
        const status = input.status || (resubscribe ? 'SUBSCRIBED' : existing.status);
        const update: Partial<ContactFields> = {
          firstName: blankToNull(input.firstName) ?? existing.firstName,
          lastName: blankToNull(input.lastName) ?? existing.lastName,
          phone: blankToNull(input.phone) ?? existing.phone,
          status,
          ...(source.kind === 'FORM' ? { formSignupAt: new Date() } : {}),
          // A new signup, or any change back to subscribed, ends an unanswered cleanup question.
          ...(source.kind === 'FORM' || (status === 'SUBSCRIBED' && existing.status !== 'SUBSCRIBED')
            ? { lastChanceSentAt: null }
            : {}),
          // Waking a dormant contact restarts the cleanup clock, or the next run would undo it.
          ...(existing.status === 'DORMANT' && status === 'SUBSCRIBED' ? { lastEngagedAt: new Date() } : {}),
        };
        if (input.customFields && Object.keys(input.customFields).length > 0) {
          update.customFields = { ...((existing.customFields as Record<string, any>) || {}), ...input.customFields };
        }
        contact = await store.updateContact(existing.id, update);
        becameSubscribed = existing.status !== 'SUBSCRIBED' && contact.status === 'SUBSCRIBED';
      }

      if (becameSubscribed) {
        await emit({ type: 'CONTACT_SUBSCRIBED', contactId: contact.id }, cause);
      }

      const addedTagIds: string[] = [];
      const tagRefs = [
        ...(input.tagIds || []).filter(Boolean).map((id) => ({ id })),
        ...(input.tagNames || []).map((n) => n?.trim()).filter(Boolean).map((name) => ({ name: name as string })),
      ];
      for (const ref of tagRefs) {
        const res = await intake.tag(contact.id, ref, source);
        if (res?.added) addedTagIds.push(res.tagId);
      }

      if (source.kind === 'FORM') {
        await emit({ type: 'FORM_SUBMITTED', contactId: contact.id, formId: source.formId }, cause);
      }

      return { contact, created: !existing, addedTagIds };
    },

    async tag(contactId, ref, source) {
      const tag = 'id' in ref ? await store.findTagById(ref.id) : await store.findOrCreateTagByName(ref.name);
      if (!tag) return null;
      const added = await store.attachTag(contactId, tag.id);
      if (added) {
        await emit({ type: 'TAG_ADDED', contactId, tagId: tag.id }, causeOf(source));
      }
      return { tagId: tag.id, added };
    },

    async untag(contactId, tagId) {
      return store.detachTag(contactId, tagId);
    },
  };
  return intake;
}

export const prismaIntakeStore: IntakeStore = {
  findContactByEmail: (email) => db.contact.findUnique({ where: { email } }),
  findContactById: (id) => db.contact.findUnique({ where: { id } }),
  createContact: (data) => db.contact.create({ data }),
  updateContact: (id, data) => db.contact.update({ where: { id }, data }),
  findTagById: (id) => db.tag.findUnique({ where: { id }, select: { id: true } }),
  findOrCreateTagByName: (name) =>
    db.tag.upsert({ where: { name }, create: { name }, update: {}, select: { id: true } }),
  async attachTag(contactId, tagId) {
    try {
      await db.contactTag.upsert({
        where: { contactId_tagId: { contactId, tagId } },
        create: { contactId, tagId },
        update: {},
      });
      return true;
    } catch {
      return false;
    }
  },
  async detachTag(contactId, tagId) {
    const res = await db.contactTag.deleteMany({ where: { contactId, tagId } });
    return res.count > 0;
  },
  async findSuppression(email) {
    const row = await db.suppression.findUnique({ where: { email }, select: { reason: true } });
    return row?.reason ?? null;
  },
  async liftSuppression(email) {
    await db.suppression.deleteMany({ where: { email } });
  },
};

/**
 * Fans a contact event out to Event Rules and to active workflows with a matching trigger.
 * A workflow never re-triggers itself from a change its own run made.
 */
export const emitContactEvent: EmitContactEvent = async (event, cause) => {
  try {
    const { dispatchAutomationEvent } = await import('@/lib/rules-engine');
    await dispatchAutomationEvent(event);
  } catch (err) {
    console.error(`Error dispatching rules for ${event.type}:`, err);
  }

  const triggerType = event.type === 'CONTACT_SUBSCRIBED' ? 'SUBSCRIBER_CREATED' : event.type;
  try {
    const workflows = await db.workflow.findMany({ where: { status: 'ACTIVE', triggerType } });
    if (workflows.length === 0) return;

    const contact = await db.contact.findUnique({ where: { id: event.contactId } });
    const { triggerWorkflow } = await import('@/lib/workflows/executor');

    for (const wf of workflows) {
      if (wf.id === cause.workflowId) continue;
      const trigger = ((wf.triggerConfig as any)?.canvasNodes || []).find((n: any) => n.type === 'TRIGGER');
      const filter = trigger?.config || {};
      if (event.type === 'TAG_ADDED' && filter.tagId && filter.tagId !== event.tagId) continue;
      if (event.type === 'FORM_SUBMITTED' && filter.formId && filter.formId !== event.formId) continue;

      await triggerWorkflow(
        wf.id,
        {
          event: event.type,
          email: contact?.email,
          firstName: contact?.firstName,
          lastName: contact?.lastName,
          phone: contact?.phone,
          ...('tagId' in event ? { tagId: event.tagId } : {}),
          ...('formId' in event ? { formId: event.formId } : {}),
        },
        event.contactId
      );
    }
  } catch (err) {
    console.error(`Error triggering workflows for ${event.type}:`, err);
  }
};

export const contactIntake = createContactIntake(prismaIntakeStore, emitContactEvent, (email) =>
  checkAddress(email, { lookupMx: cachedMxLookup })
);
