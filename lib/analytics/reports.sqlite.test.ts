import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Runs the real SQL against a real SQLite database built from the migrations.
const sqlite: any = (process as any).getBuiltinModule?.('node:sqlite');
const database: any = sqlite ? new sqlite.DatabaseSync(':memory:') : null;

vi.mock('@/lib/db', () => ({
  db: { $queryRawUnsafe: async (sql: string, ...params: unknown[]) => database.prepare(sql).all(...params) },
}));
vi.mock('@/lib/deliverability/alerts', () => ({ raiseAlert: vi.fn(), resolveAlert: vi.fn() }));

import { providerBreakdown } from './reports';
import { inboxProviderOf } from '@/lib/deliverability/inbox-provider';

const T = Date.parse('2026-12-20T10:00:00.000Z');

describe.skipIf(!database)('providerBreakdown on real SQLite', () => {
  beforeAll(() => {
    const dir = join(process.cwd(), 'prisma/migrations');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) database.exec(readFileSync(join(dir, f), 'utf8'));
    database.exec(`INSERT INTO "Broadcast"(id,title,subject,htmlContent,updatedAt) VALUES ('b1','t','s','h',0),('b2','t','s','h',0)`);
    const recipient = database.prepare(`INSERT INTO "BroadcastRecipient"(id,broadcastId,email) VALUES (?,?,?)`);
    const log = database.prepare(
      `INSERT INTO "EmailLog"(id,toEmail,subject,status,origin,originId,createdAt,inboxProvider) VALUES (?,?,?,?,?,?,?,?)`
    );
    const add = (id: string, broadcast: string, email: string, status: string, provider: string | null) => {
      recipient.run(`r-${id}`, broadcast, email);
      log.run(`l-${id}`, email, 's', status, 'CAMPAIGN', `r-${id}`, T, provider);
    };
    add('g1', 'b1', 'a@gmail.com', 'SENT', 'gmail');
    add('g2', 'b1', 'b@gmail.com', 'BOUNCED', 'gmail');
    add('g3', 'b1', 'c@gmail.com', 'BOUNCED', 'gmail'); // refused below
    add('g4', 'b1', 'd@gmail.com', 'COMPLAINED', 'gmail');
    add('o1', 'b1', 'a@outlook.com', 'SENT', 'outlook');
    add('x1', 'b1', 'a@corp.io', 'SENT', 'other');
    add('x2', 'b1', 'b@corp.io', 'SENT', null); // never backfilled: counts as other
    add('f1', 'b1', 'a@yahoo.com', 'FAILED', 'yahoo'); // not sent, so yahoo is left out
    add('n1', 'b2', 'a@gmail.com', 'SENT', 'gmail'); // another campaign
    database.exec(`UPDATE "EmailLog" SET deliveredAt = ${T} WHERE id IN ('l-g1','l-g4','l-o1')`);
    database.exec(`UPDATE "EmailLog" SET refusedAt = ${T}, bounceKind = 'unsolicited' WHERE id = 'l-g3'`);
    database.exec(`UPDATE "EmailLog" SET openedAt = ${T} WHERE id IN ('l-g1','l-o1')`);
    database.exec(`UPDATE "EmailLog" SET machineOpenAt = ${T} WHERE id IN ('l-g4','l-x1')`);
    database.exec(`UPDATE "EmailLog" SET clickedAt = ${T} WHERE id = 'l-g1'`);
    database.exec(`UPDATE "EmailLog" SET unsubscribedAt = ${T} WHERE id = 'l-x1'`);
  });

  it('splits one campaign by provider, in fixed order, leaving out providers with nothing sent', async () => {
    expect(await providerBreakdown('b1')).toEqual([
      { provider: 'gmail', sent: 4, delivered: 2, bounced: 1, refused: 1, complained: 1, opened: 1, clicked: 1, unsubscribed: 0 },
      { provider: 'outlook', sent: 1, delivered: 1, bounced: 0, refused: 0, complained: 0, opened: 1, clicked: 0, unsubscribed: 0 },
      { provider: 'other', sent: 2, delivered: 0, bounced: 0, refused: 0, complained: 0, opened: 0, clicked: 0, unsubscribed: 1 },
    ]);
  });

  it('a campaign with no delivery events at all shows delivered as unknown, not 0', async () => {
    expect(await providerBreakdown('b2')).toEqual([
      { provider: 'gmail', sent: 1, delivered: null, bounced: 0, refused: 0, complained: 0, opened: 0, clicked: 0, unsubscribed: 0 },
    ]);
  });

  it('a campaign with no sent emails has no rows', async () => {
    expect(await providerBreakdown('nope')).toEqual([]);
  });
});

describe.skipIf(!database)('0019 backfill matches inboxProviderOf', () => {
  it('gives every sample address the provider the code gives', () => {
    const emails = [
      'a@gmail.com', 'A@GMAIL.COM', 'a@googlemail.com', 'a@outlook.com', 'a@outlook.fr', 'a@hotmail.co.uk', 'a@Hotmail.com',
      'a@live.com', 'a@live.co.uk', 'a@msn.com', 'a@yahoo.com', 'a@yahoo.co.in', 'a@ymail.com', 'a@rocketmail.com', 'a@aol.com',
      'a@icloud.com', 'a@me.com', 'a@mac.com', 'a@example.com', 'a@mygmail.com', 'a@gmail.com.evil.io', 'a@liveandlearn.com', 'a@msn.org',
      'gmail.com', 'a@b@gmail.com', 'a@gmail.com ', ' a@gmail.com\t', 'a@outlook.', 'a@hotmail.', 'a@live.', 'a@yahoo.', 'noatsign', 'a@', '@', '', 'A@HOTMAIL.CO.UK', 'x@Yahoo.Com', 'a@ICLOUD.com', 'a@constructor', 'a@gmail.com@evil.io',
    ];
    const fresh = new sqlite.DatabaseSync(':memory:');
    const dir = join(process.cwd(), 'prisma/migrations');
    // Everything before 0019, then rows with no provider, then the 0019 migration itself.
    const files = readdirSync(dir).filter((n) => n.endsWith('.sql')).sort();
    for (const f of files.filter((n) => n < '0019')) fresh.exec(readFileSync(join(dir, f), 'utf8'));
    emails.forEach((email, i) =>
      fresh.prepare(`INSERT INTO "EmailLog"(id,toEmail,subject,status) VALUES (?,?,?,?)`).run(`l${i}`, email, 's', 'SENT')
    );
    for (const f of files.filter((n) => n >= '0019' && n.startsWith('0019'))) fresh.exec(readFileSync(join(dir, f), 'utf8'));
    const rows = fresh.prepare(`SELECT toEmail, inboxProvider FROM "EmailLog"`).all() as Array<{ toEmail: string; inboxProvider: string }>;
    expect(rows).toHaveLength(emails.length);
    for (const row of rows) expect([row.toEmail, row.inboxProvider]).toEqual([row.toEmail, inboxProviderOf(row.toEmail)]);
  });
});
