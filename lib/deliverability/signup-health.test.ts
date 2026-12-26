import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Holding, releasing and the confirm rate, through the real Prisma client, on a SQLite file built
// from the migrations. Only the provider send is faked: it logs the email as the real one does.
const sqlite: any = (process as any).getBuiltinModule?.('node:sqlite');
const state = vi.hoisted(() => ({ client: null as any }));

vi.mock('@/lib/db', () => ({
  db: new Proxy(
    {},
    {
      get: (_t, prop) => {
        const value = state.client[prop];
        return typeof value === 'function' ? value.bind(state.client) : value;
      },
    }
  ),
}));

const send = vi.hoisted(() => vi.fn());
vi.mock('@/lib/email/delivery', () => ({ sendEmail: send }));

import { checkConfirmationRates, checkSignupBounces, releaseForm, sendHeldConfirmations } from './signup-health';
import { startDoubleOptIn } from '@/lib/contacts/opt-in';
import { recordDeliveryEvent } from '@/lib/email/bounces';

let folder = '';
let prisma: PrismaClient;
beforeAll(() => {
  if (!sqlite) return;
  process.env.AUTH_SECRET ||= 'test-secret';
  folder = mkdtempSync(join(tmpdir(), 'emailkit-signup-'));
  const file = join(folder, 'test.db');
  const database = new sqlite.DatabaseSync(file);
  const dir = join(process.cwd(), 'prisma/migrations');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) database.exec(readFileSync(join(dir, f), 'utf8'));
  database.close();
  prisma = new PrismaClient({ datasourceUrl: `file:${file}` });
  state.client = prisma;
});
afterAll(async () => {
  await prisma?.$disconnect();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

const NOW = new Date('2026-12-26T12:00:00Z');
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

beforeEach(async () => {
  if (!sqlite) return;
  send.mockReset();
  send.mockImplementation(async (o: any) => {
    await prisma.emailLog.create({ data: { toEmail: o.to, subject: o.subject, origin: o.origin, originId: o.originId } });
    return { ok: true, provider: 'SES' };
  });
  await prisma.emailLog.deleteMany();
  await prisma.contact.deleteMany();
  await prisma.form.deleteMany();
  await prisma.suppression.deleteMany();
  await prisma.deliverabilityAlert.deleteMany();
});

const makeForm = (data: object = {}) => prisma.form.create({ data: { id: 'f1', name: 'Newsletter', doubleOptIn: true, ...data } });

/** `count` confirmation emails for the form, the first `bounced` of them bounced. */
async function confirmations(count: number, bounced: number, ageHours = 1) {
  for (let i = 0; i < count; i++) {
    await prisma.emailLog.create({
      data: {
        toEmail: `p${i}@acme.com`,
        subject: 'Confirm',
        origin: 'OPT_IN',
        originId: 'f1',
        createdAt: hoursAgo(ageHours),
        ...(i < bounced ? { status: 'BOUNCED', bouncedAt: new Date() } : {}),
      },
    });
  }
}

const alert = (key: string) => prisma.deliverabilityAlert.findUnique({ where: { key } });
const form = () => prisma.form.findUniqueOrThrow({ where: { id: 'f1' } });

describe.skipIf(!sqlite)('a form whose confirmations bounce', () => {
  it('10 of 40 bounced holds the form', async () => {
    await makeForm();
    await confirmations(40, 10);
    await expect(checkSignupBounces('f1')).resolves.toBe(true);
    expect((await form()).emailsHeldAt).toBeInstanceOf(Date);
    expect((await form()).emailsHeldReason).toBe('10 of the last 40 confirmation emails bounced.');
    expect(await alert('signup_hold:f1')).toMatchObject({ kind: 'signup_hold', resolvedAt: null });
  });

  it('9 bounced does not hold', async () => {
    await makeForm();
    await confirmations(40, 9);
    await expect(checkSignupBounces('f1')).resolves.toBe(false);
    expect((await form()).emailsHeldAt).toBeNull();
    expect(await alert('signup_hold:f1')).toBeNull();
  });

  it('a bounce of a confirmation email checks the form', async () => {
    await makeForm();
    await confirmations(40, 9);
    await recordDeliveryEvent({ email: 'p20@acme.com', kind: 'hard_bounce', reason: '550 5.1.1 user unknown' });
    expect((await form()).emailsHeldAt).toBeInstanceOf(Date);
  });

  it('a held signup is kept and sent once, after release, at most 40 a tick', async () => {
    const held = await makeForm({ emailsHeldAt: new Date() });
    for (let i = 0; i < 41; i++) {
      await expect(startDoubleOptIn({ email: `n${i}@acme.com` }, held, 'https://m.test')).resolves.toBe('held');
    }
    expect(send).not.toHaveBeenCalled();
    expect(await prisma.contact.count({ where: { status: 'PENDING', optInHeldAt: { not: null } } })).toBe(41);

    await expect(sendHeldConfirmations()).resolves.toBe(0); // still held
    await releaseForm('f1');
    expect((await form()).emailsHeldAt).toBeNull();
    expect((await alert('signup_hold:f1'))?.resolvedAt ?? null).toBeNull(); // none was raised here
    await expect(sendHeldConfirmations()).resolves.toBe(40);
    await expect(sendHeldConfirmations()).resolves.toBe(1);
    await expect(sendHeldConfirmations()).resolves.toBe(0);
    expect(send).toHaveBeenCalledTimes(41);
    expect(new Set(send.mock.calls.map((c) => c[0].to)).size).toBe(41);
    expect(send.mock.calls[0][0]).toMatchObject({ origin: 'OPT_IN', originId: 'f1' });
  });

  it('never sends twice when two ticks overlap', async () => {
    const held = await makeForm({ emailsHeldAt: new Date() });
    await startDoubleOptIn({ email: 'n@acme.com' }, held, 'https://m.test');
    await releaseForm('f1');
    await Promise.all([sendHeldConfirmations(), sendHeldConfirmations()]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('a new signup after release is sent at once and not again by the tick', async () => {
    const held = await makeForm({ emailsHeldAt: new Date() });
    await startDoubleOptIn({ email: 'n@acme.com' }, held, 'https://m.test');
    await releaseForm('f1');
    await startDoubleOptIn({ email: 'n@acme.com' }, await form(), 'https://m.test');
    await sendHeldConfirmations();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('only clears a held contact who is no longer pending or is suppressed', async () => {
    const held = await makeForm({ emailsHeldAt: new Date() });
    await startDoubleOptIn({ email: 'done@acme.com' }, held, 'https://m.test');
    await startDoubleOptIn({ email: 'gone@acme.com' }, held, 'https://m.test');
    await prisma.contact.update({ where: { email: 'done@acme.com' }, data: { status: 'SUBSCRIBED' } });
    await prisma.suppression.create({ data: { email: 'gone@acme.com', reason: 'COMPLAINT' } });
    await releaseForm('f1');
    await sendHeldConfirmations();
    expect(send).not.toHaveBeenCalled();
    expect(await prisma.contact.count({ where: { optInHeldAt: { not: null } } })).toBe(0);
  });

  it('keeps a throttled confirmation for the next tick, but not a send of unknown outcome', async () => {
    const held = await makeForm({ emailsHeldAt: new Date() });
    await startDoubleOptIn({ email: 'n@acme.com' }, held, 'https://m.test');
    await releaseForm('f1');
    send.mockResolvedValueOnce({ ok: false, retryable: true });
    await expect(sendHeldConfirmations()).resolves.toBe(0);
    send.mockResolvedValueOnce({ ok: false });
    await sendHeldConfirmations();
    await sendHeldConfirmations();
    expect(send).toHaveBeenCalledTimes(2);
  });

  /** Two held signups, released. */
  const twoHeld = async () => {
    const held = await makeForm({ emailsHeldAt: new Date() });
    await startDoubleOptIn({ email: 'a@acme.com' }, held, 'https://m.test');
    await startDoubleOptIn({ email: 'b@acme.com' }, held, 'https://m.test');
    await releaseForm('f1');
  };
  const stillHeld = () => prisma.contact.count({ where: { optInHeldAt: { not: null } } });
  const recipients = () => send.mock.calls.map((c) => c[0].to);

  it('keeps a rejected confirmation, stops the batch and tries the others first', async () => {
    await twoHeld();
    send.mockResolvedValueOnce({ ok: false, status: 403, notSent: true });
    await expect(sendHeldConfirmations()).resolves.toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await stillHeld()).toBe(2);
    await expect(sendHeldConfirmations()).resolves.toBe(2);
    expect(recipients()).toEqual(['a@acme.com', 'b@acme.com', 'a@acme.com']);
    expect(await stillHeld()).toBe(0);
  });

  it('keeps a confirmation when something throws before it is sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await twoHeld();
    send.mockRejectedValueOnce(new Error('database is busy'));
    await expect(sendHeldConfirmations()).resolves.toBe(0);
    expect(await stillHeld()).toBe(2);
    await expect(sendHeldConfirmations()).resolves.toBe(2);
    expect(await stillHeld()).toBe(0);
  });

  const badRecipient = { ok: false, status: 422, error: 'Invalid `to` field.', notSent: true };

  it('clears a rejected recipient and carries on with the batch', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await twoHeld();
    send.mockResolvedValueOnce(badRecipient);
    await expect(sendHeldConfirmations()).resolves.toBe(1);
    expect(recipients()).toEqual(['a@acme.com', 'b@acme.com']);
    expect(await stillHeld()).toBe(0);
  });

  it('gives up after the third rejection it cannot explain', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const held = await makeForm({ emailsHeldAt: new Date() });
    await startDoubleOptIn({ email: 'a@acme.com' }, held, 'https://m.test');
    await releaseForm('f1');
    send.mockResolvedValue({ ok: false, status: 400, error: 'Bad request', notSent: true });
    await sendHeldConfirmations();
    await sendHeldConfirmations();
    expect(await stillHeld()).toBe(1);
    await sendHeldConfirmations();
    expect(await stillHeld()).toBe(0);
    await sendHeldConfirmations();
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('never gives up because of a fault in the account', async () => {
    await twoHeld();
    send.mockResolvedValue({ ok: false, status: 401, error: 'Bad key', notSent: true });
    for (let i = 0; i < 8; i++) await sendHeldConfirmations();
    expect(send).toHaveBeenCalledTimes(8);
    expect(await stillHeld()).toBe(2);
  });

  it('starts both counts again when the person signs up again', async () => {
    const held = await makeForm({ emailsHeldAt: new Date() });
    await startDoubleOptIn({ email: 'a@acme.com' }, held, 'https://m.test');
    await prisma.contact.update({ where: { email: 'a@acme.com' }, data: { optInHeldAttempts: 2, optInHeldDeferrals: 9 } });
    await startDoubleOptIn({ email: 'a@acme.com' }, held, 'https://m.test');
    const contact = await prisma.contact.findUniqueOrThrow({ where: { email: 'a@acme.com' } });
    expect(contact.optInHeldAttempts).toBe(0);
    expect(contact.optInHeldDeferrals).toBe(0);
  });

  const rcpt = (reply: string) => ({ ok: false, error: `Can't send mail - all recipients were rejected: ${reply}`, notSent: true });
  const greylisted = rcpt('450 4.2.0 <a@acme.com>: Recipient address rejected: Greylisted');
  const contactA = () => prisma.contact.findUniqueOrThrow({ where: { email: 'a@acme.com' } });

  it('puts a recipient deferral at the back of the queue and carries on with the batch', async () => {
    await twoHeld();
    send.mockResolvedValueOnce(greylisted);
    await expect(sendHeldConfirmations()).resolves.toBe(1);
    expect(recipients()).toEqual(['a@acme.com', 'b@acme.com']);
    const a = await contactA();
    expect(a.optInHeldAt).toBeInstanceOf(Date);
    expect(a.optInHeldDeferrals).toBe(1);
    expect(a.optInHeldAttempts).toBe(0);
    await expect(sendHeldConfirmations()).resolves.toBe(1);
    expect(await stillHeld()).toBe(0);
  });

  it('a deferred signup goes behind the others still waiting', async () => {
    const held = await makeForm({ emailsHeldAt: new Date() });
    for (const e of ['a', 'b', 'c']) await startDoubleOptIn({ email: `${e}@acme.com` }, held, 'https://m.test');
    await releaseForm('f1');
    // The first tick only reaches a: b and c are kept back by a throttle.
    send.mockResolvedValueOnce(greylisted).mockResolvedValueOnce({ ok: false, retryable: true });
    await sendHeldConfirmations();
    await sendHeldConfirmations();
    expect(recipients()).toEqual(['a@acme.com', 'b@acme.com', 'b@acme.com', 'c@acme.com', 'a@acme.com']);
  });

  it.each([
    ['421', { ok: false, error: 'Message failed: 421 Try again later', notSent: true }],
    ['4.7.x', rcpt('451 4.7.1 Ratelimit "hostinger_out_ratelimit" exceeded')],
    ['rate-limit wording', rcpt('450 4.2.0 <a@acme.com>: Too many connections, throttled')],
  ])('a %s throttle stops the batch without counting against the contact', async (_label, result) => {
    await twoHeld();
    send.mockResolvedValue(result);
    for (let i = 0; i < 12; i++) await sendHeldConfirmations();
    expect(send).toHaveBeenCalledTimes(12);
    expect(await stillHeld()).toBe(2);
    const a = await contactA();
    expect(a.optInHeldDeferrals).toBe(0);
    expect(a.optInHeldAttempts).toBe(0);
  });

  it('gives up on the tenth recipient deferral', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const held = await makeForm({ emailsHeldAt: new Date() });
    await startDoubleOptIn({ email: 'a@acme.com' }, held, 'https://m.test');
    await releaseForm('f1');
    send.mockResolvedValue(greylisted);
    for (let i = 0; i < 9; i++) await sendHeldConfirmations();
    expect(await stillHeld()).toBe(1);
    expect((await contactA()).optInHeldDeferrals).toBe(9);
    await sendHeldConfirmations();
    expect(await stillHeld()).toBe(0);
    expect((await contactA()).optInHeldDeferrals).toBe(10);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('deferred too often'), expect.anything(), expect.anything());
    await sendHeldConfirmations();
    expect(send).toHaveBeenCalledTimes(10);
  });

  it('counts only bounces since the release', async () => {
    await makeForm();
    await confirmations(40, 10);
    await checkSignupBounces('f1');
    await releaseForm('f1');
    expect((await alert('signup_hold:f1'))?.resolvedAt).toBeInstanceOf(Date);
    await expect(checkSignupBounces('f1')).resolves.toBe(false);
  });
});

describe.skipIf(!sqlite)('the confirm rate', () => {
  const subscribe = (n: number) =>
    Promise.all(
      Array.from({ length: n }, (_, i) => prisma.contact.create({ data: { email: `p${i}@acme.com`, status: 'SUBSCRIBED' } }))
    );

  it('3% confirm rate alerts', async () => {
    await makeForm();
    await confirmations(100, 0, 72);
    await subscribe(3);
    await checkConfirmationRates();
    expect(await alert('confirmation_rate:f1')).toMatchObject({ kind: 'confirmation_rate', resolvedAt: null });
    expect((await form()).emailsHeldAt).toBeNull(); // alert only
  });

  it('5% does not alert, and resolves an open alert', async () => {
    await makeForm();
    await confirmations(100, 0, 72);
    await subscribe(3);
    await checkConfirmationRates();
    await prisma.contact.create({ data: { email: 'p50@acme.com', status: 'SUBSCRIBED' } });
    await prisma.contact.create({
      data: { email: 'p51@acme.com', status: 'UNSUBSCRIBED', customFields: { dpdpaConsent: { confirmedAt: NOW.toISOString() } } },
    });
    await checkConfirmationRates();
    expect((await alert('confirmation_rate:f1'))?.resolvedAt).toBeInstanceOf(Date);
  });

  it('ignores emails younger than 48 hours and too few to judge', async () => {
    await makeForm();
    await confirmations(100, 0, 24);
    await checkConfirmationRates();
    await prisma.emailLog.deleteMany();
    await confirmations(19, 0, 72);
    await checkConfirmationRates();
    expect(await alert('confirmation_rate:f1')).toBeNull();
  });
});
