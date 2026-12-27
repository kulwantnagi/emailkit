import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// The real queries run through Prisma against a real SQLite file built from the migrations.
const sqlite: any = (process as any).getBuiltinModule?.('node:sqlite');
const env = vi.hoisted(() => {
  process.env.DATABASE_URL = `file:${process.env.TMPDIR || '/tmp/'}dead-test-${process.pid}-${Date.now()}.db`;
  return { file: process.env.DATABASE_URL.slice('file:'.length) };
});
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: async () => ({ user: { id: 'u', role: 'super_admin' } }) }));

import { db } from '@/lib/db';
import { DELETE } from '@/app/api/suppressions/route';
import { recordDeliveryEvent } from '@/lib/email/bounces';
import { recheckDomains, runDailySweep, runWeeklyRecheck, sweepFullMailboxes } from './dead-mailboxes';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// A Sunday, 04:00 UTC.
const NOW = new Date('2026-12-27T04:00:00.000Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

let seq = 0;
async function contact(email = `c${++seq}@x.co`, status = 'SUBSCRIBED') {
  return db.contact.create({ data: { email, status } });
}
const statusOf = async (email: string) => (await db.contact.findUniqueOrThrow({ where: { email } })).status;
const suppression = async (email: string) => (await db.suppression.findUnique({ where: { email } }))?.reason ?? null;
const log = (toEmail: string, data: Record<string, any>) => db.emailLog.create({ data: { toEmail, subject: 's', ...data } });
const full = (toEmail: string, days: number) =>
  log(toEmail, { bounceKind: 'mailbox_full', softBouncedAt: ago(days), createdAt: ago(days) });

/** Domains d0.test to d<n-1>.test, one subscriber each. */
async function domains(n: number) {
  for (let i = 0; i < n; i++) await contact(`a@d${i}.test`);
}
const lookup = (answers: Record<string, boolean | null> = {}) => vi.fn(async (d: string) => (d in answers ? answers[d] : true));
const check = (domain: string) => db.domainCheck.findUnique({ where: { domain } });

describe.skipIf(!sqlite)('dead mailboxes and domains on real SQLite', () => {
  beforeAll(() => {
    const database = new sqlite.DatabaseSync(env.file);
    const dir = join(process.cwd(), 'prisma/migrations');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) database.exec(readFileSync(join(dir, f), 'utf8'));
    database.close();
  });
  afterAll(async () => {
    await db.$disconnect();
    rmSync(env.file, { force: true });
  });
  beforeEach(async () => {
    for (const t of ['EmailLog', 'Suppression', 'Contact', 'DomainCheck', 'EmailSetting']) {
      await db.$executeRawUnsafe(`DELETE FROM "${t}"`);
    }
    await db.emailSetting.create({ data: { id: 'default' } });
  });

  it('full for 7 days with nothing delivered retires the contact', async () => {
    const dead = await contact();
    const close = await contact();
    const dormant = await contact(undefined, 'DORMANT');
    const gone = await contact(undefined, 'UNSUBSCRIBED');
    for (const c of [dead, dormant, gone]) {
      await full(c.email, 9);
      await full(c.email, 2);
    }
    await full(close.email, 7);
    await full(close.email, 1); // only 6 days apart

    expect(await sweepFullMailboxes(NOW)).toBe(3);
    expect(await statusOf(dead.email)).toBe('BOUNCED');
    expect(await statusOf(dormant.email)).toBe('BOUNCED');
    expect(await statusOf(close.email)).toBe('SUBSCRIBED');
    expect(await statusOf(gone.email)).toBe('UNSUBSCRIBED');
    expect(await suppression(dead.email)).toBe('BOUNCED');
    expect(await suppression(gone.email)).toBe('BOUNCED');
    expect(await suppression(close.email)).toBeNull();
    // Already retired: not found again.
    expect(await sweepFullMailboxes(NOW)).toBe(0);
  });

  it('one bounce is not enough where no delivery is ever reported', async () => {
    const once = await contact();
    await full(once.email, 20);
    expect(await db.emailLog.count({ where: { deliveredAt: { not: null } } })).toBe(0);
    expect(await sweepFullMailboxes(NOW)).toBe(0);
    await full(once.email, 13);
    expect(await sweepFullMailboxes(NOW)).toBe(1);
  });

  it('a delivery, an open or a click since saves it', async () => {
    const proofs = ['deliveredAt', 'openedAt', 'clickedAt'];
    for (const proof of proofs) {
      const c = await contact(`${proof.toLowerCase()}@x.co`);
      await full(c.email, 20);
      await log(c.email, { [proof]: ago(15), createdAt: ago(16) });
      await full(c.email, 9);
    }
    // Proof after the second bounce counts too.
    const late = await contact();
    await full(late.email, 12);
    await full(late.email, 3);
    await log(late.email, { openedAt: ago(1), createdAt: ago(5) });
    // A scanner's open is no proof, and neither is mail that arrived before the mailbox filled up.
    const dead = await contact();
    await log(dead.email, { deliveredAt: ago(25), createdAt: ago(25) });
    await full(dead.email, 20);
    await log(dead.email, { machineOpenAt: ago(15), createdAt: ago(16) });
    await full(dead.email, 9);

    expect(await sweepFullMailboxes(NOW)).toBe(1);
    expect(await statusOf(dead.email)).toBe('BOUNCED');
    expect(await statusOf(late.email)).toBe('SUBSCRIBED');
    for (const proof of proofs) expect(await statusOf(`${proof.toLowerCase()}@x.co`)).toBe('SUBSCRIBED');
  });

  it('ignores a bounce older than 30 days', async () => {
    const c = await contact();
    await full(c.email, 31);
    await full(c.email, 2);
    // Also a row from before softBouncedAt, which only has its send time.
    await log(c.email, { bounceKind: 'mailbox_full', createdAt: ago(200) });
    expect(await sweepFullMailboxes(NOW)).toBe(0);
  });

  /** The team removes the suppression (at NOW) and subscribes the contact again. */
  async function lift(email: string) {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(NOW);
      const url = `https://app.test/api/suppressions?email=${encodeURIComponent(email)}`;
      const res = await DELETE(new NextRequest(url, { method: 'DELETE' }), { params: Promise.resolve({}) });
      expect(res.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
    await db.contact.update({ where: { email }, data: { status: 'SUBSCRIBED' } });
  }

  it('a lifted suppression is not undone by the earlier bounces', async () => {
    const c = await contact();
    await full(c.email, 9);
    await full(c.email, 2);
    expect(await sweepFullMailboxes(NOW)).toBe(1);
    await lift(c.email);
    expect(await sweepFullMailboxes(later(DAY))).toBe(0);
    expect(await statusOf(c.email)).toBe('SUBSCRIBED');
    expect(await suppression(c.email)).toBeNull();
  });

  it('new bounces after a lift retire the address again', async () => {
    const c = await contact();
    await full(c.email, 9);
    await full(c.email, 2);
    await sweepFullMailboxes(NOW);
    await lift(c.email);
    await full(c.email, -2);
    // One new bounce is not paired with the earlier ones.
    expect(await sweepFullMailboxes(later(3 * DAY))).toBe(0);
    await full(c.email, -9);
    expect(await sweepFullMailboxes(later(10 * DAY))).toBe(1);
    expect(await statusOf(c.email)).toBe('BOUNCED');
  });

  it('removing another kind of suppression does not clear bounces', async () => {
    const c = await contact();
    await db.suppression.create({ data: { email: c.email, reason: 'MANUAL' } });
    await lift(c.email);
    expect((await db.contact.findUniqueOrThrow({ where: { email: c.email } })).bouncesClearedAt).toBeNull();
  });

  it('counts from when the bounce was reported, not when the email was sent', async () => {
    const c = await contact();
    await full(c.email, 12);
    await log(c.email, { messageId: 'm1', createdAt: ago(11) });
    const report = { email: c.email, kind: 'soft_bounce' as const, reason: '452 4.2.2 mailbox full', messageId: 'm1' };
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(ago(6));
      await recordDeliveryEvent(report);
      // The same report again does not restart the clock.
      vi.setSystemTime(ago(1));
      await recordDeliveryEvent(report);
    } finally {
      vi.useRealTimers();
    }
    expect((await db.emailLog.findFirstOrThrow({ where: { messageId: 'm1' } })).softBouncedAt).toEqual(ago(6));
    // 12 and 6 days ago are only 6 days apart, though the email was sent 11 days ago.
    expect(await sweepFullMailboxes(NOW)).toBe(0);
  });

  it('an abandoned soft bounce retires at once, but leaves an unsubscriber unsubscribed', async () => {
    const c = await contact();
    const gone = await contact(undefined, 'UNSUBSCRIBED');
    const reason = '550 The account has been disabled';
    await recordDeliveryEvent({ email: c.email, kind: 'soft_bounce', reason });
    await recordDeliveryEvent({ email: gone.email, kind: 'soft_bounce', reason });
    expect(await statusOf(c.email)).toBe('BOUNCED');
    expect(await suppression(c.email)).toBe('BOUNCED');
    expect(await statusOf(gone.email)).toBe('UNSUBSCRIBED');
    expect(await suppression(gone.email)).toBe('BOUNCED');
  });

  it('the daily sweep runs once a day', async () => {
    const c = await contact();
    await full(c.email, 9);
    await full(c.email, 1);
    expect(await runDailySweep(NOW)).toBe(1);
    expect((await db.emailSetting.findFirstOrThrow()).fullMailboxSweptOn).toBe('2026-12-27');
    expect(await runDailySweep(later(HOUR))).toBeNull();
    expect(await runDailySweep(later(DAY))).toBe(0);
  });

  it('one MX failure only marks failedAt', async () => {
    await domains(5);
    expect(await recheckDomains(NOW, lookup({ 'd0.test': false }))).toEqual({ checked: 5, dead: 0, aborted: false });
    expect(await check('d0.test')).toMatchObject({ hasMx: false, failedAt: NOW, checkedAt: NOW });
    expect(await check('d1.test')).toMatchObject({ hasMx: true, failedAt: null, checkedAt: NOW });
    expect(await statusOf('a@d0.test')).toBe('SUBSCRIBED');

    // Failing again too soon retires nothing and keeps the first failure's time.
    expect((await recheckDomains(later(23 * HOUR), lookup({ 'd0.test': false }))).dead).toBe(0);
    expect((await check('d0.test'))!.failedAt).toEqual(NOW);
    expect(await statusOf('a@d0.test')).toBe('SUBSCRIBED');
  });

  it('second failure 24 h later retires the domain', async () => {
    await domains(5);
    await contact('b@D0.test', 'DORMANT');
    await contact('u@d0.test', 'UNSUBSCRIBED');
    const down = lookup({ 'd0.test': false });
    await recheckDomains(NOW, down);
    expect(await recheckDomains(later(24 * HOUR), down)).toEqual({ checked: 5, dead: 1, aborted: false });
    expect(await statusOf('a@d0.test')).toBe('BOUNCED');
    expect(await statusOf('b@D0.test')).toBe('BOUNCED');
    expect(await statusOf('u@d0.test')).toBe('UNSUBSCRIBED');
    expect(await suppression('a@d0.test')).toBe('BOUNCED');
    expect(await suppression('u@d0.test')).toBe('BOUNCED');
    expect(await statusOf('a@d1.test')).toBe('SUBSCRIBED');
    expect(await suppression('a@d1.test')).toBeNull();
  });

  it('25% failing aborts the run', async () => {
    await domains(4);
    await db.domainCheck.create({ data: { domain: 'd0.test', hasMx: false, checkedAt: ago(7), failedAt: ago(7) } });
    expect(await recheckDomains(NOW, lookup({ 'd0.test': false }))).toEqual({ checked: 4, dead: 0, aborted: true });
    expect(await statusOf('a@d0.test')).toBe('SUBSCRIBED');
    expect(await check('d0.test')).toMatchObject({ checkedAt: NOW, hasMx: false, failedAt: ago(7) });
    expect(await check('d1.test')).toMatchObject({ checkedAt: NOW, hasMx: null, failedAt: null });
  });

  it('a lookup error is not a failure and does not count towards the 20%', async () => {
    await domains(10);
    const answers = { 'd0.test': false, 'd1.test': false, 'd2.test': null };
    const flaky = vi.fn(async (d: string) => {
      if (d === 'd3.test') throw new Error('timeout');
      return lookup(answers)(d);
    });
    expect(await recheckDomains(NOW, flaky)).toEqual({ checked: 10, dead: 0, aborted: false });
    for (const domain of ['d2.test', 'd3.test']) {
      expect(await check(domain)).toMatchObject({ hasMx: null, failedAt: null, checkedAt: NOW });
    }
    // An error after a first failure neither confirms it nor clears it.
    await recheckDomains(later(7 * DAY), lookup({ 'd0.test': null }));
    expect((await check('d0.test'))!.failedAt).toEqual(NOW);
    expect(await statusOf('a@d0.test')).toBe('SUBSCRIBED');
  });

  it('more than 20% errors aborts and changes nothing', async () => {
    await domains(4);
    expect(await recheckDomains(NOW, lookup({ 'd0.test': null }))).toEqual({ checked: 4, dead: 0, aborted: true });
    expect(await check('d0.test')).toMatchObject({ checkedAt: NOW, hasMx: null, failedAt: null });
  });

  it('after an aborted batch the next week moves on to other domains', async () => {
    await db.contact.createMany({ data: Array.from({ length: 250 }, (_, i) => ({ email: `a@w${i}.test` })) });
    const down = vi.fn(async (_domain: string) => false);
    expect(await runWeeklyRecheck(NOW, down)).toMatchObject({ checked: 200, aborted: true });
    const first = new Set(down.mock.calls.map(([d]) => d));
    down.mockClear();
    await runWeeklyRecheck(later(7 * DAY), down);
    const second = down.mock.calls.map(([d]) => d);
    expect(second.filter((d) => !first.has(d))).toHaveLength(50);
    expect(await db.domainCheck.count({ where: { failedAt: { not: null } } })).toBe(0);
    expect(await db.contact.count({ where: { status: 'SUBSCRIBED' } })).toBe(250);
  });

  it("never retires a big provider's domain", async () => {
    await domains(8);
    await contact('a@gmail.com');
    await contact('a@hotmail.co.uk');
    const down = lookup({ 'gmail.com': false, 'hotmail.co.uk': false });
    await recheckDomains(NOW, down);
    expect((await recheckDomains(later(7 * DAY), down)).dead).toBe(0);
    expect(await statusOf('a@gmail.com')).toBe('SUBSCRIBED');
    expect(await statusOf('a@hotmail.co.uk')).toBe('SUBSCRIBED');
    expect((await check('gmail.com'))!.failedAt).toBeNull();
  });

  it('an MX answer clears failedAt, so the next failure is a first one again', async () => {
    await domains(5);
    const down = lookup({ 'd0.test': false });
    await recheckDomains(NOW, down);
    await recheckDomains(later(7 * DAY), lookup());
    expect(await check('d0.test')).toMatchObject({ hasMx: true, failedAt: null });
    expect((await recheckDomains(later(14 * DAY), down)).dead).toBe(0);
    expect(await statusOf('a@d0.test')).toBe('SUBSCRIBED');
  });

  it('never looks up or retires a domain that is not a plain ASCII domain', async () => {
    await domains(5);
    const odd = ['a@m\u00fcnchen.de', 'a@bad_host.com', 'a@nodot', 'a@good.com@x', 'a@-x.com', 'a@x.123', 'a@x.c', `a@${'l'.repeat(64)}.com`];
    for (const email of odd) await contact(email);
    const down = vi.fn(async (d: string) => !/^d\d\.test$/.test(d) ? false : true);
    expect(await recheckDomains(NOW, down)).toEqual({ checked: 5, dead: 0, aborted: false });
    await recheckDomains(later(7 * DAY), down);
    expect(down.mock.calls.map(([d]) => d).every((d) => /^d\d\.test$/.test(d))).toBe(true);
    for (const email of odd) expect(await statusOf(email)).toBe('SUBSCRIBED');
  });

  it('the weekly recheck runs on Sunday from 04:00, 200 domains a tick, once', async () => {
    await db.contact.createMany({ data: Array.from({ length: 201 }, (_, i) => ({ email: `a@w${i}.test` })) });
    const up = lookup();
    expect(await runWeeklyRecheck(later(-HOUR), up)).toBeNull(); // Sunday 03:00
    expect(await runWeeklyRecheck(later(DAY), up)).toBeNull(); // Monday
    expect(await runWeeklyRecheck(NOW, up)).toMatchObject({ checked: 200 });
    expect((await db.emailSetting.findFirstOrThrow()).domainsRecheckedOn).toBeNull();
    expect(await runWeeklyRecheck(later(60_000), up)).toMatchObject({ checked: 1 });
    expect((await db.emailSetting.findFirstOrThrow()).domainsRecheckedOn).toBe('2026-12-27');
    expect(await runWeeklyRecheck(later(120_000), up)).toBeNull();
    expect(up).toHaveBeenCalledTimes(201);
    expect(await runWeeklyRecheck(later(7 * DAY), up)).toMatchObject({ checked: 200 });
  });

  it('an aborted run is not retried until next week', async () => {
    await domains(2);
    const down = lookup({ 'd0.test': false });
    expect(await runWeeklyRecheck(NOW, down)).toMatchObject({ aborted: true });
    expect(await runWeeklyRecheck(later(60_000), down)).toBeNull();
  });
});
