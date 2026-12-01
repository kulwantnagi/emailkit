import { describe, it, expect } from 'vitest';
import type { Contact } from '@prisma/client';
import { createContactIntake, type ContactEvent, type EventCause, type IntakeStore } from './intake';

function memoryIntake(suppressed: Record<string, string> = {}) {
  const suppression = new Map(Object.entries(suppressed));
  const contacts = new Map<string, Contact>();
  const tags = new Map<string, { id: string; name: string }>([['t-vip', { id: 't-vip', name: 'vip' }]]);
  const links = new Set<string>();
  const events: { event: ContactEvent; cause: EventCause }[] = [];
  let seq = 0;

  const store: IntakeStore = {
    async findContactByEmail(email) {
      return [...contacts.values()].find((c) => c.email === email) ?? null;
    },
    async findContactById(id) {
      return contacts.get(id) ?? null;
    },
    async createContact(data) {
      const c = { id: `c${++seq}`, engagementScore: 3, lastEngagedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data } as Contact;
      contacts.set(c.id, c);
      return c;
    },
    async updateContact(id, data) {
      const c = { ...contacts.get(id)!, ...data } as Contact;
      contacts.set(id, c);
      return c;
    },
    async findTagById(id) {
      return tags.get(id) ?? null;
    },
    async findOrCreateTagByName(name) {
      const found = [...tags.values()].find((t) => t.name === name);
      if (found) return found;
      const t = { id: `t-${name}`, name };
      tags.set(t.id, t);
      return t;
    },
    async attachTag(contactId, tagId) {
      const key = `${contactId}:${tagId}`;
      if (links.has(key)) return false;
      links.add(key);
      return true;
    },
    async detachTag(contactId, tagId) {
      return links.delete(`${contactId}:${tagId}`);
    },
    async findSuppression(email) {
      return suppression.get(email) ?? null;
    },
    async liftSuppression(email) {
      suppression.delete(email);
    },
  };

  const intake = createContactIntake(store, async (event, cause) => {
    events.push({ event, cause });
  });
  return { intake, events, suppression };
}

const types = (events: { event: ContactEvent }[]) => events.map((e) => e.event.type);

describe('Contact Intake module', () => {
  it('fires CONTACT_SUBSCRIBED and TAG_ADDED for a new form signup, then FORM_SUBMITTED', async () => {
    const { intake, events } = memoryIntake();
    await intake.capture({ email: ' Alex@Example.com ', tagIds: ['t-vip'] }, { kind: 'FORM', formId: 'f1' });
    expect(types(events)).toEqual(['CONTACT_SUBSCRIBED', 'TAG_ADDED', 'FORM_SUBMITTED']);
  });

  it('does not re-fire CONTACT_SUBSCRIBED when an existing subscriber is updated', async () => {
    const { intake, events } = memoryIntake();
    await intake.capture({ email: 'a@x.com' }, { kind: 'API' });
    events.length = 0;
    await intake.capture({ email: 'a@x.com', firstName: 'A' }, { kind: 'API' });
    expect(events).toEqual([]);
  });

  it('forms re-subscribe an unsubscribed contact; webhooks and imports do not', async () => {
    const { intake, events } = memoryIntake();
    await intake.capture({ email: 'a@x.com', status: 'UNSUBSCRIBED' }, { kind: 'API' });

    const viaWebhook = await intake.capture({ email: 'a@x.com' }, { kind: 'WEBHOOK', workflowId: 'w1' });
    expect(viaWebhook.contact.status).toBe('UNSUBSCRIBED');
    const viaImport = await intake.capture({ email: 'a@x.com' }, { kind: 'IMPORT' });
    expect(viaImport.contact.status).toBe('UNSUBSCRIBED');

    const viaForm = await intake.capture({ email: 'a@x.com' }, { kind: 'FORM', formId: 'f1' });
    expect(viaForm.contact.status).toBe('SUBSCRIBED');
    expect(types(events)).toContain('CONTACT_SUBSCRIBED');
  });

  it('fires TAG_ADDED only when the tag is new, whatever the source', async () => {
    const { intake, events } = memoryIntake();
    const { contact } = await intake.capture({ email: 'a@x.com' }, { kind: 'IMPORT' });
    events.length = 0;

    await intake.tag(contact.id, { name: 'buyers' }, { kind: 'IMPORT' });
    await intake.tag(contact.id, { name: 'buyers' }, { kind: 'LINK' });
    expect(types(events)).toEqual(['TAG_ADDED']);
  });

  it('merges custom fields instead of replacing them', async () => {
    const { intake } = memoryIntake();
    await intake.capture({ email: 'a@x.com', customFields: { plan: 'pro' } }, { kind: 'WEBHOOK', workflowId: 'w1' });
    const { contact } = await intake.capture({ email: 'a@x.com', customFields: { city: 'Pune' } }, { kind: 'WEBHOOK', workflowId: 'w1' });
    expect(contact.customFields).toEqual({ plan: 'pro', city: 'Pune' });
  });

  it('marks workflow-caused events so the workflow does not re-trigger itself', async () => {
    const { intake, events } = memoryIntake();
    const { contact } = await intake.capture({ email: 'a@x.com' }, { kind: 'API' });
    await intake.tag(contact.id, { id: 't-vip' }, { kind: 'WORKFLOW', workflowId: 'w9' });
    expect(events.at(-1)!.cause).toEqual({ workflowId: 'w9' });
  });

  it('keeps a suppressed address out when an import or the API adds it again', async () => {
    const { intake, events } = memoryIntake({ 'gone@x.com': 'UNSUBSCRIBED', 'dead@x.com': 'BOUNCED' });
    const a = await intake.capture({ email: 'gone@x.com', status: 'SUBSCRIBED' }, { kind: 'IMPORT' });
    const b = await intake.capture({ email: 'dead@x.com' }, { kind: 'API' });
    expect(a.contact.status).toBe('UNSUBSCRIBED');
    expect(b.contact.status).toBe('BOUNCED');
    expect(types(events)).not.toContain('CONTACT_SUBSCRIBED');
  });

  it('lets a form lift an unsubscribe, but never a bounce, complaint or manual block', async () => {
    const { intake, suppression } = memoryIntake({ 'back@x.com': 'UNSUBSCRIBED', 'spam@x.com': 'COMPLAINT', 'never@x.com': 'MANUAL' });
    const never = await intake.capture({ email: 'never@x.com' }, { kind: 'FORM', formId: 'f1' });
    expect(never.contact.status).toBe('UNSUBSCRIBED');
    expect(suppression.has('never@x.com')).toBe(true);
    const back = await intake.capture({ email: 'back@x.com' }, { kind: 'FORM', formId: 'f1' });
    const spam = await intake.capture({ email: 'spam@x.com' }, { kind: 'FORM', formId: 'f1' });
    expect(back.contact.status).toBe('SUBSCRIBED');
    expect(suppression.has('back@x.com')).toBe(false);
    expect(spam.contact.status).toBe('UNSUBSCRIBED');
    expect(suppression.has('spam@x.com')).toBe(true);
  });

  it('does not let a form revive a bounced contact', async () => {
    const { intake } = memoryIntake();
    await intake.capture({ email: 'a@x.com', status: 'BOUNCED' }, { kind: 'API' });
    const again = await intake.capture({ email: 'a@x.com' }, { kind: 'FORM', formId: 'f1' });
    expect(again.contact.status).toBe('BOUNCED');
  });

  it('rejects invalid emails', async () => {
    const { intake } = memoryIntake();
    await expect(intake.capture({ email: 'nope' }, { kind: 'API' })).rejects.toThrow('valid email');
  });
});
