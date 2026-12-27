import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// The real queries run through Prisma against a real SQLite file built from the migrations.
const sqlite: any = (process as any).getBuiltinModule?.('node:sqlite');
const env = vi.hoisted(() => {
  process.env.AUTH_SECRET = 'test-secret';
  process.env.DATABASE_URL = `file:${process.env.TMPDIR || '/tmp/'}cleanup-test-${process.pid}-${Date.now()}.db`;
  return { file: process.env.DATABASE_URL.slice('file:'.length) };
});
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: async () => ({ user: { id: 'u', role: 'super_admin' } }) }));
vi.mock('@/lib/http/rate-limit', () => ({
  LIMITS: { preferences: {} },
  clientAddress: () => 'x',
  rateLimit: async () => ({ allowed: true }),
}));

import { db } from '@/lib/db';
import { APP_URL } from '@/lib/config/app';
import { cleanupPreview, dailyCap, isCold, runCleanup, runDailyCleanup } from './cleanup';
import { createOutbox, prismaDeliveryLog, recordClick } from '@/lib/email/outbound';
import { touchContactEngagement } from '@/lib/engagement';
import { PUT } from '@/app/api/contacts/[id]/route';
import { signLink } from '@/lib/email/links';
import { SENDABLE_CONTACT } from '@/lib/segments/audience';
import { contactIntake } from '@/lib/contacts/intake';
import { GET, POST } from '@/app/api/keep/route';
import { GET as PREVIEW } from '@/app/api/settings/cleanup/route';

const DAY = 86_400_000;
const NOW = new Date('2026-12-26T03:00:00.000Z');
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
const S = { issues: 6, days: 180 };

const sent: Array<{ to: string; subject: string; html: string }> = [];
let failWith: { error: string; retryable?: boolean; notSent?: boolean } | null = null;
const outbox = createOutbox({
  transport: {
    provider: 'TEST',
    async send(envelope: any) {
      if (failWith) return { ok: false, provider: 'TEST', ...failWith };
      sent.push(envelope);
      return { ok: true, provider: 'TEST' };
    },
  } as any,
  log: prismaDeliveryLog,
  baseUrl: APP_URL,
  senderAddress: '1 High St',
  trackOpens: true,
  trackClicks: true,
});

let seq = 0;
async function contact(data: Record<string, any> = {}, ignored = 0, sentAt = ago(5)) {
  const id = `c${++seq}`;
  const row = await db.contact.create({ data: { id, email: `${id}@x.co`, createdAt: ago(400), ...data } });
  for (let i = 0; i < ignored; i++) {
    await db.broadcastRecipient.create({
      data: { broadcastId: 'b1', contactId: id, email: row.email, status: 'DELIVERED', createdAt: sentAt },
    });
  }
  return row;
}
const reload = (id: string) => db.contact.findUniqueOrThrow({ where: { id } });
const keepUrl = (id: string, sig = signLink('keep', id)) => `https://app.test/api/keep?c=${id}&s=${sig}`;
const keep = (method: 'GET' | 'POST', url: string) =>
  (method === 'GET' ? GET : POST)(new NextRequest(url, { method }), { params: Promise.resolve({}) });

describe('isCold', () => {
  const base = { createdAt: ago(400), formSignupAt: null };
  it('6 ignored campaigns over 180 days is cold', () => {
    expect(isCold({ ...base, lastEngagedAt: ago(180), campaignsSinceEngaged: 6 }, S, NOW)).toBe(true);
  });
  it('5 ignored is not', () => {
    expect(isCold({ ...base, lastEngagedAt: ago(200), campaignsSinceEngaged: 5 }, S, NOW)).toBe(false);
    expect(isCold({ ...base, lastEngagedAt: ago(179), campaignsSinceEngaged: 6 }, S, NOW)).toBe(false);
  });
  it('never engaged after 3 campaigns and 30 days is cold', () => {
    const c = { lastEngagedAt: null, createdAt: ago(30), formSignupAt: null, campaignsSinceEngaged: 3 };
    expect(isCold(c, S, NOW)).toBe(true);
    expect(isCold({ ...c, campaignsSinceEngaged: 2 }, S, NOW)).toBe(false);
  });
  it('new signup is never cold', () => {
    expect(isCold({ lastEngagedAt: null, createdAt: ago(29), formSignupAt: null, campaignsSinceEngaged: 20 }, S, NOW)).toBe(false);
    // signing up again restarts the clock, for both rules
    expect(isCold({ lastEngagedAt: null, createdAt: ago(400), formSignupAt: ago(1), campaignsSinceEngaged: 20 }, S, NOW)).toBe(false);
    expect(isCold({ lastEngagedAt: ago(300), createdAt: ago(400), formSignupAt: ago(1), campaignsSinceEngaged: 20 }, S, NOW)).toBe(false);
  });
});

describe('dailyCap', () => {
  it('is 2% of subscribers, from 20 to 500', () => {
    expect([0, 999, 1000, 5000, 25_000, 1_000_000].map(dailyCap)).toEqual([20, 20, 20, 100, 500, 500]);
  });
});

describe.skipIf(!sqlite)('list cleanup on real SQLite', () => {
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
    sent.length = 0;
    failWith = null;
    for (const t of ['EmailClick', 'EmailLog', 'BroadcastRecipient', 'Broadcast', 'Suppression', 'Contact', 'EmailSetting']) {
      await db.$executeRawUnsafe(`DELETE FROM "${t}"`);
    }
    await db.broadcast.create({ data: { id: 'b1', title: 't', subject: 's', htmlContent: 'h' } });
    await db.emailSetting.create({ data: { id: 'default', companyName: 'Acme & Co', companyAddress: '1 High St' } });
  });

  it('last chance goes once', async () => {
    const cold = await contact({ lastEngagedAt: ago(200) }, 6, ago(5));
    const fine = await contact({ lastEngagedAt: ago(200) }, 5);
    await contact({ lastEngagedAt: ago(2) }, 6, ago(5)); // engaged after those campaigns
    await contact({ status: 'UNSUBSCRIBED' }, 3);
    await contact({ emailValidation: 'INVALID' }, 3);
    const blocked = await contact({}, 3);
    await db.suppression.create({ data: { email: blocked.email, reason: 'MANUAL' } });

    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 1, dormant: 0 });
    expect(await runCleanup(new Date(NOW.getTime() + DAY), outbox)).toMatchObject({ lastChance: 0 });
    expect(sent.map((m) => m.to)).toEqual([cold.email]);
    expect(sent[0].subject).toBe('Do you still want emails from Acme & Co?');
    expect(sent[0].html).toContain('Yes, keep sending them');
    expect(sent[0].html).toContain(`/api/keep?c=${cold.id}&amp;s=${signLink('keep', cold.id)}`);
    expect(sent[0].html).toContain('/api/unsubscribe');
    expect(sent[0].html).toContain('1 High St');
    expect((await reload(cold.id)).lastChanceSentAt).toEqual(NOW);
    expect((await reload(fine.id)).lastChanceSentAt).toBeNull();
    const log = await db.emailLog.findFirstOrThrow();
    expect(log).toMatchObject({ origin: 'WORKFLOW', originId: cold.id, contactId: cold.id });
  });

  it('no click in 14 days makes dormant', async () => {
    const quiet = await contact({ lastChanceSentAt: ago(15) });
    const recent = await contact({ lastChanceSentAt: ago(13) });
    const answered = await contact({ lastChanceSentAt: ago(15), lastEngagedAt: ago(10) });
    const signedUp = await contact({ lastChanceSentAt: ago(15), formSignupAt: ago(10) });
    const gone = await contact({ lastChanceSentAt: ago(15), status: 'UNSUBSCRIBED' });

    expect(await runCleanup(NOW, outbox)).toMatchObject({ dormant: 1 });
    expect((await reload(quiet.id)).status).toBe('DORMANT');
    for (const c of [recent, answered, signedUp]) expect((await reload(c.id)).status).toBe('SUBSCRIBED');
    expect((await reload(gone.id)).status).toBe('UNSUBSCRIBED');
    expect(sent).toHaveLength(0);
  });

  it('dormant contacts are left out of campaign audiences', async () => {
    await contact({ status: 'DORMANT' });
    const ok = await contact();
    expect((await db.contact.findMany({ where: SENDABLE_CONTACT })).map((c) => c.id)).toEqual([ok.id]);
  });

  it('a machine click does not save them', async () => {
    const c = await contact({ lastEngagedAt: ago(200) }, 6);
    await runCleanup(NOW, outbox);
    // The keep link is not routed through the click tracker.
    expect(sent[0].html).not.toContain('/api/track/click');
    // A link scanner fetches the link: a page with a button, and nothing changes.
    const page = await keep('GET', keepUrl(c.id));
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('<form method="post"');
    // A scanner clicking a tracked link in the same email counts for nothing either.
    const log = await db.emailLog.findFirstOrThrow();
    await recordClick(log.id, 'https://x.co', { userAgent: 'curl/8', now: Date.now() });
    expect((await reload(c.id)).lastChanceSentAt).toEqual(NOW);
    expect(await runCleanup(new Date(NOW.getTime() + 15 * DAY), outbox)).toMatchObject({ dormant: 1 });
  });

  it('pressing the button keeps them', async () => {
    const c = await contact({ lastChanceSentAt: ago(3), status: 'DORMANT' });
    const res = await keep('POST', keepUrl(c.id));
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('https://app.test/kept');
    const after = await reload(c.id);
    expect(after).toMatchObject({ status: 'SUBSCRIBED', lastChanceSentAt: null });
    expect(after.lastEngagedAt).not.toBeNull();
  });

  it('the button never resubscribes someone who left or bounced', async () => {
    for (const status of ['UNSUBSCRIBED', 'BOUNCED', 'PENDING']) {
      const c = await contact({ status });
      await keep('POST', keepUrl(c.id));
      expect((await reload(c.id)).status).toBe(status);
    }
  });

  it('a bad signature changes nothing', async () => {
    const c = await contact({ status: 'DORMANT', lastChanceSentAt: ago(20) });
    for (const method of ['GET', 'POST'] as const) {
      expect((await keep(method, keepUrl(c.id, 'nope'))).status).toBe(400);
    }
    expect((await reload(c.id)).status).toBe('DORMANT');
  });

  it("a click in the contact's own email wakes them; engagement alone never changes status", async () => {
    const c = await contact({ status: 'DORMANT', lastChanceSentAt: ago(20) });
    await touchContactEngagement(c.id);
    expect(await reload(c.id)).toMatchObject({ status: 'DORMANT', lastChanceSentAt: ago(20) });
    for (const status of ['DORMANT', 'UNSUBSCRIBED']) {
      const who = await contact({ status, lastChanceSentAt: ago(20) });
      const log = await db.emailLog.create({ data: { toEmail: who.email, subject: 's', contactId: who.id } });
      await recordClick(log.id);
      expect((await reload(who.id)).status).toBe(status === 'DORMANT' ? 'SUBSCRIBED' : status);
      expect((await reload(who.id)).lastChanceSentAt).toBeNull();
    }
  });

  it('any change back to subscribed clears the question', async () => {
    const byAdmin = await contact({ status: 'UNSUBSCRIBED', lastChanceSentAt: ago(20) });
    await PUT(new NextRequest('https://app.test/x', { method: 'PUT', body: JSON.stringify({ status: 'SUBSCRIBED' }) }), {
      params: Promise.resolve({ id: byAdmin.id }),
    });
    // double opt-in confirm without a form, and a form signup by someone already subscribed
    const confirmed = await contact({ status: 'PENDING', lastChanceSentAt: ago(20) });
    await contactIntake.capture({ email: confirmed.email, status: 'SUBSCRIBED' }, { kind: 'API' }, { ignoreSuppression: true });
    const again = await contact({ lastChanceSentAt: ago(3) });
    await contactIntake.capture({ email: again.email }, { kind: 'FORM', formId: 'f1' });
    const edited = await contact({ lastChanceSentAt: ago(3) });
    await contactIntake.capture({ email: edited.email, firstName: 'N' }, { kind: 'API' });
    for (const c of [byAdmin, confirmed, again]) expect((await reload(c.id)).lastChanceSentAt).toBeNull();
    expect((await reload(edited.id)).lastChanceSentAt).toEqual(ago(3));
  });

  it('does nothing while open and click tracking are both off', async () => {
    const asked = await contact({ lastChanceSentAt: ago(15) });
    await contact({}, 3);
    await db.emailSetting.update({ where: { id: 'default' }, data: { trackOpens: false, trackClicks: false } });
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 0, dormant: 0 });
    expect((await reload(asked.id)).status).toBe('SUBSCRIBED');
    await db.emailSetting.update({ where: { id: 'default' }, data: { trackClicks: true } });
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 1, dormant: 1 });
  });

  it('a send that definitely did not go out is not counted as asked; three in a row end the run', async () => {
    for (let i = 0; i < 5; i++) await contact({}, 3);
    failWith = { error: 'bad key', notSent: true };
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 0, more: false });
    expect(await db.contact.count({ where: { lastChanceSentAt: { not: null } } })).toBe(0);
    expect(await db.emailLog.count()).toBe(3);
  });

  it('a form signup wakes a dormant contact', async () => {
    const c = await contact({ status: 'DORMANT', lastChanceSentAt: ago(20) });
    await contactIntake.capture({ email: c.email }, { kind: 'FORM', formId: 'f1' });
    expect(await reload(c.id)).toMatchObject({ status: 'SUBSCRIBED', lastChanceSentAt: null });
  });

  it('stop pauses cleanup', async () => {
    const quiet = await contact({ lastChanceSentAt: ago(15) });
    await contact({}, 3);
    await db.emailSetting.update({ where: { id: 'default' }, data: { sendingStoppedAt: NOW } });
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 0, dormant: 0 });
    expect((await reload(quiet.id)).status).toBe('SUBSCRIBED');
    expect(sent).toHaveLength(0);
  });

  it('does nothing when switched off, and uses the saved numbers', async () => {
    await contact({ lastEngagedAt: ago(40) }, 2);
    await db.emailSetting.update({ where: { id: 'default' }, data: { cleanupEnabled: false, cleanupIssues: 2, cleanupDays: 30 } });
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 0 });
    await db.emailSetting.update({ where: { id: 'default' }, data: { cleanupEnabled: true } });
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 1 });
  });

  it('sends nothing without a postal address', async () => {
    await contact({}, 3);
    await db.emailSetting.update({ where: { id: 'default' }, data: { companyAddress: ' ' } });
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 0 });
    expect(sent).toHaveLength(0);
  });

  it('counts campaigns whatever way the dates were stored', async () => {
    const c = await contact({}, 0);
    for (const at of ['2026-12-20 10:00:00', '2026-12-21T10:00:00.000+00:00', Date.parse('2026-12-22T10:00:00Z')]) {
      await db.$executeRawUnsafe(
        `INSERT INTO "BroadcastRecipient"(id,broadcastId,contactId,email,status,createdAt) VALUES (?,'b1',?,'a@x.co','OPENED',?)`,
        `r${++seq}`, c.id, at
      );
    }
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 1 });
  });

  it('a throttled send is tried again; any other failure counts as sent, and three in a row end the run', async () => {
    const all = [];
    for (let i = 0; i < 5; i++) all.push(await contact({}, 3));
    const marked = () => db.contact.count({ where: { lastChanceSentAt: { not: null } } });

    failWith = { error: 'slow down', retryable: true };
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 0, more: true });
    expect(await marked()).toBe(0);

    failWith = { error: 'timed out' };
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 0, more: false });
    expect(await marked()).toBe(3);
  });

  it('asks no more than the daily cap across ticks, and counts afresh the next day', async () => {
    for (let i = 0; i < 45; i++) await contact({}, 3); // cap: 20
    const run = (at: Date) => runCleanup(at, outbox, 8);
    expect(await run(NOW)).toMatchObject({ lastChance: 8, more: true });
    expect(await run(NOW)).toMatchObject({ lastChance: 8, more: true });
    expect(await run(NOW)).toMatchObject({ lastChance: 4, more: false });
    expect(await run(NOW)).toMatchObject({ lastChance: 0, more: false });
    expect(sent).toHaveLength(20);
    expect(await run(new Date(NOW.getTime() + DAY))).toMatchObject({ lastChance: 8 });
    expect(sent).toHaveLength(28);
  });

  it('a send that did not go out does not use up the day', async () => {
    for (let i = 0; i < 25; i++) await contact({}, 3);
    failWith = { error: 'slow down', retryable: true };
    await runCleanup(NOW, outbox);
    failWith = { error: 'bad key', notSent: true };
    await runCleanup(NOW, outbox);
    failWith = null;
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 20, more: false });
  });

  it('an error before the send releases the claim', async () => {
    const c = await contact({}, 3);
    const broken = createOutbox({
      transport: { provider: 'TEST', send: async () => ({ ok: true, provider: 'TEST' }) } as any,
      log: { open: async () => { throw new Error('database busy'); }, close: async () => {} },
      baseUrl: APP_URL,
      trackOpens: true,
      trackClicks: true,
    });
    expect(await runCleanup(NOW, broken)).toMatchObject({ lastChance: 0 });
    expect((await reload(c.id)).lastChanceSentAt).toBeNull();
    expect(await runCleanup(NOW, outbox)).toMatchObject({ lastChance: 1 });
  });

  it('a dormant contact subscribed again through the API starts the clock afresh', async () => {
    const c = await contact({ status: 'DORMANT', lastEngagedAt: ago(300), lastChanceSentAt: ago(20) }, 6);
    await contactIntake.capture({ email: c.email, status: 'SUBSCRIBED' }, { kind: 'API' });
    const after = await reload(c.id);
    expect(after.status).toBe('SUBSCRIBED');
    expect(after.lastEngagedAt!.getTime()).toBeGreaterThan(Date.now() - 60_000);
    // Any other update leaves the date alone.
    const other = await contact({ lastEngagedAt: ago(300) });
    await contactIntake.capture({ email: other.email, status: 'SUBSCRIBED' }, { kind: 'API' });
    expect((await reload(other.id)).lastEngagedAt).toEqual(ago(300));
  });

  it('tells the settings page how many would be asked now and the daily cap', async () => {
    for (let i = 0; i < 25; i++) await contact({}, 3);
    await contact();
    expect(await cleanupPreview(NOW)).toEqual({ due: 25, perDay: 20 });
    const res = await PREVIEW(new NextRequest('https://app.test/api/settings/cleanup'), { params: Promise.resolve({}) });
    expect(await res.json()).toMatchObject({ success: true, data: { perDay: 20 } });
    expect(sent).toHaveLength(0);
  });

  it('runs once a day from 03:00 UTC, a batch per tick until done', async () => {
    // Enough readers for a daily cap above 45.
    await db.contact.createMany({ data: Array.from({ length: 2500 }, (_, i) => ({ email: `new${i}@x.co`, createdAt: NOW })) });
    for (let i = 0; i < 45; i++) await contact({}, 3);
    const tick = (iso: string) => runDailyCleanup(new Date(iso), async () => outbox);
    expect(await tick('2026-12-26T02:59:00Z')).toBeNull();
    expect(await tick('2026-12-26T03:00:00Z')).toMatchObject({ lastChance: 40, more: true });
    expect(await tick('2026-12-26T03:01:00Z')).toMatchObject({ lastChance: 5, more: false });
    expect(await tick('2026-12-26T03:02:00Z')).toBeNull();
    expect(await tick('2026-12-27T03:00:00Z')).toMatchObject({ lastChance: 0 });
  });
});
