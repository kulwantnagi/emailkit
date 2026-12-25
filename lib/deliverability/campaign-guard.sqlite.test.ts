import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

// Runs the real counting SQL against a real SQLite database built from the migrations.
const sqlite: any = (process as any).getBuiltinModule?.('node:sqlite');
const database: any = sqlite ? new sqlite.DatabaseSync(':memory:') : null;

vi.mock('@/lib/db', () => ({
  db: {
    $queryRawUnsafe: async (sql: string, ...params: unknown[]) =>
      database.prepare(sql).all(...params),
  },
}));
vi.mock('./alerts', () => ({ raiseAlert: vi.fn(), resolveAlert: vi.fn() }));

import { campaignCounts, countCampaignEmails, countsWhere } from './campaign-guard';

const T = Date.parse('2026-12-20T10:00:00.000Z');
// The three ways a createdAt can be stored: Prisma on SQLite (integer ms), Prisma on D1 (ISO text), a column default.
const stored = {
  integerMs: (ms: number) => ms,
  isoText: (ms: number) => new Date(ms).toISOString().replace('Z', '+00:00'),
  defaultText: (ms: number) => new Date(ms).toISOString().slice(0, 19).replace('T', ' '),
};

describe.skipIf(!database)('campaign counts on real SQLite', () => {
  beforeAll(() => {
    const dir = join(process.cwd(), 'prisma/migrations');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) database.exec(readFileSync(join(dir, f), 'utf8'));
    database.exec(`INSERT INTO "Broadcast"(id,title,subject,htmlContent,updatedAt) VALUES ('b1','t','s','h',0)`);
    const recipient = database.prepare(`INSERT INTO "BroadcastRecipient"(id,broadcastId,email) VALUES (?,?,?)`);
    const log = database.prepare(
      `INSERT INTO "EmailLog"(id,toEmail,subject,status,origin,originId,createdAt,unsubscribedAt) VALUES (?,?,?,?,?,?,?,?)`
    );
    // before = one hour before T, after = one hour after, in each storage format
    (Object.keys(stored) as (keyof typeof stored)[]).forEach((format, i) => {
      for (const [when, ms] of [['before', T - 3_600_000], ['after', T + 3_600_000]] as const) {
        const id = `${format}-${when}`;
        recipient.run(`r-${id}`, 'b1', `${id}@x.co`);
        log.run(`l-${id}`, `${id}@x.co`, 's', when === 'after' ? 'BOUNCED' : 'SENT', 'CAMPAIGN', `r-${id}`, stored[format](ms), null);
      }
      void i;
    });
    // noise: another campaign's email and a non-campaign email
    database.exec(`INSERT INTO "Broadcast"(id,title,subject,htmlContent,updatedAt) VALUES ('b2','t','s','h',0)`);
    recipient.run('r-other', 'b2', 'o@x.co');
    log.run('l-other', 'o@x.co', 's', 'SENT', 'CAMPAIGN', 'r-other', T, null);
    // refusals: a bounce that is a refusal, and a SENT email that carries refusedAt (counts as refused, not bounced)
    database.exec(`INSERT INTO "Broadcast"(id,title,subject,htmlContent,updatedAt) VALUES ('b3','t','s','h',0)`);
    recipient.run('r-ref1', 'b3', 'ref1@x.co');
    recipient.run('r-ref2', 'b3', 'ref2@x.co');
    recipient.run('r-hard', 'b3', 'hard@x.co');
    recipient.run('r-ok', 'b3', 'ok@x.co');
    log.run('l-ref1', 'ref1@x.co', 's', 'BOUNCED', 'CAMPAIGN', 'r-ref1', T, null);
    log.run('l-ref2', 'ref2@x.co', 's', 'BOUNCED', 'CAMPAIGN', 'r-ref2', T, null);
    log.run('l-hard', 'hard@x.co', 's', 'BOUNCED', 'CAMPAIGN', 'r-hard', T, null);
    log.run('l-ok', 'ok@x.co', 's', 'SENT', 'CAMPAIGN', 'r-ok', T, null);
    database.exec(`UPDATE "EmailLog" SET refusedAt = ${T}, bounceKind = 'unsolicited' WHERE id IN ('l-ref1','l-ref2')`);
    log.run('l-seq', 's@x.co', 's', 'SENT', 'SEQUENCE', 'r-other', T, null);
  });

  it('counts every email of the campaign when there is no `since`', async () => {
    expect(await campaignCounts('b1')).toMatchObject({ sent: 6, bounced: 3 });
  });

  it('`since` keeps only later emails, whichever format createdAt was stored in', async () => {
    expect(await campaignCounts('b1', new Date(T))).toMatchObject({ sent: 3, bounced: 3 });
    expect(await campaignCounts('b1', new Date(T + 7_200_000))).toMatchObject({ sent: 0 });
  });

  it('counts the whole instance without a broadcast filter', async () => {
    expect((await countCampaignEmails({})).sent).toBe(11);
    expect((await countCampaignEmails({ since: new Date(T + 1) })).sent).toBe(3);
  });

  it('a refused email is not counted in bounced; it is counted in refused and in sent', async () => {
    expect(await campaignCounts('b3')).toMatchObject({ sent: 4, bounced: 1, refused: 2 });
    expect(await campaignCounts('b1')).toMatchObject({ refused: 0 });
  });

  it('looks up both tables by index', () => {
    const { from, params } = countsWhere({ broadcastId: 'b1', since: new Date(T) });
    const plan = database.prepare(`EXPLAIN QUERY PLAN SELECT COUNT(*) ${from}`).all(...params).map((r: any) => r.detail).join('\n');
    // The campaign's recipients first, then each email by (origin, originId): no table scan.
    expect(plan).toMatch(/SEARCH r USING INDEX BroadcastRecipient_broadcastId\w*_idx \(broadcastId=\?\)\s*\n.*SEARCH l USING INDEX EmailLog_origin_originId_idx \(origin=\? AND originId=\?\)/);
    expect(plan).not.toMatch(/SCAN/);
  });
});
