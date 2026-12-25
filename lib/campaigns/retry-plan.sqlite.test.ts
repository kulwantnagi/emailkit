import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

// The tick's RETRY lookups, run through EXPLAIN QUERY PLAN on a SQLite database built from the migrations.
const sqlite: any = (process as any).getBuiltinModule?.('node:sqlite');
const database: any = sqlite ? new sqlite.DatabaseSync(':memory:') : null;

describe.skipIf(!database)('RETRY row lookups use an index', () => {
  beforeAll(() => {
    const dir = join(process.cwd(), 'prisma/migrations');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) database.exec(readFileSync(join(dir, f), 'utf8'));
  });

  const plan = (sql: string) =>
    database.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(0).map((r: any) => r.detail as string).join(' | ');

  it('finds due RETRY rows of one campaign without scanning the table', () => {
    const detail = plan(
      `SELECT id FROM "BroadcastRecipient" WHERE broadcastId = 'b1' AND status = 'RETRY' AND nextAttemptAt <= ? ORDER BY nextAttemptAt ASC LIMIT 25`
    );
    expect(detail).toMatch(/USING (COVERING )?INDEX BroadcastRecipient_/);
    expect(detail).not.toMatch(/SCAN/);
  });

  it('counts the RETRY rows of one campaign without scanning the table', () => {
    const detail = plan(`SELECT COUNT(*) FROM "BroadcastRecipient" WHERE broadcastId = 'b1' AND status = 'RETRY' AND ? = 0`);
    expect(detail).toMatch(/USING (COVERING )?INDEX BroadcastRecipient_/);
    expect(detail).not.toMatch(/SCAN/);
  });
});
