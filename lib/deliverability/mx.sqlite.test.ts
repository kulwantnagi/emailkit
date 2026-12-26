import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The MX cache and the import's left-out rules against a real SQLite database built from the migrations.
const sqlite: any = (process as any).getBuiltinModule?.('node:sqlite');
const database: any = sqlite ? new sqlite.DatabaseSync(':memory:') : null;

vi.mock('@/lib/db', () => ({
  db: {
    $queryRawUnsafe: async (sql: string, ...params: unknown[]) => database.prepare(sql).all(...params),
    $executeRawUnsafe: async (sql: string, ...params: unknown[]) => Number(database.prepare(sql).run(...params).changes),
    domainCheck: {
      findMany: async ({ where }: any) =>
        database
          .prepare('SELECT * FROM "DomainCheck" WHERE "domain" IN (SELECT value FROM json_each(?))')
          .all(JSON.stringify(where.domain.in)),
    },
  },
}));

import { cachedMxLookup } from './address-check';
import { lookupMxViaDoh } from '@/lib/email/domain-check';
import { importContactBatch } from '@/lib/contacts/bulk-import';
import { sanitizeRecord } from '@/lib/contacts/import-mapping';

const DNS: Record<string, Array<{ type: number; data: string }>> = {
  'acme.com MX': [{ type: 15, data: '10 mx.acme.com.' }],
  'nomail.com MX': [{ type: 15, data: '0 .' }],
  'aonly.com A': [{ type: 1, data: '192.0.2.1' }],
};
let asked: string[] = [];
const fakeFetch = vi.fn(async (url: string) => {
  const u = new URL(url);
  const key = `${u.searchParams.get('name')} ${u.searchParams.get('type')}`;
  asked.push(key);
  if (key.startsWith('down.com')) throw new Error('offline');
  const status = key.startsWith('gone.com') ? 3 : 0;
  return { ok: true, json: async () => ({ Status: status, Answer: DNS[key] }) } as any;
});

beforeAll(() => {
  if (!database) return;
  const dir = join(process.cwd(), 'prisma/migrations');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) database.exec(readFileSync(join(dir, f), 'utf8'));
});
beforeEach(() => {
  asked = [];
  vi.stubGlobal('fetch', fakeFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('lookupMxViaDoh', () => {
  it('reads MX, null MX, the address-record fallback and NXDOMAIN', async () => {
    expect(await lookupMxViaDoh('acme.com')).toBe(true);
    expect(await lookupMxViaDoh('nomail.com')).toBe(false);
    expect(await lookupMxViaDoh('aonly.com')).toBe(true);
    expect(await lookupMxViaDoh('empty.com')).toBe(false);
    expect(await lookupMxViaDoh('gone.com')).toBe(false);
    await expect(lookupMxViaDoh('down.com')).rejects.toThrow();
  });
});

describe.skipIf(!database)('MX cache and import on real SQLite', () => {
  beforeEach(() => database.exec('DELETE FROM "DomainCheck"; DELETE FROM "Contact"; DELETE FROM "Suppression"'));

  it('caches an answer for 7 days and never caches an error', async () => {
    expect(await cachedMxLookup('acme.com')).toBe(true);
    expect(await cachedMxLookup('acme.com')).toBe(true);
    expect(asked).toEqual(['acme.com MX']);

    database.exec(`UPDATE "DomainCheck" SET checkedAt = '${new Date(Date.now() - 8 * 86_400_000).toISOString()}'`);
    await cachedMxLookup('acme.com');
    expect(asked).toHaveLength(2);

    expect(await cachedMxLookup('down.com')).toBeNull();
    expect(database.prepare(`SELECT * FROM "DomainCheck" WHERE domain = 'down.com'`).all()).toEqual([]);
  });

  const records = (rows: Array<Record<string, unknown>>) => rows.map((r) => sanitizeRecord(r)!);
  const saved = () => database.prepare('SELECT email, emailValidation FROM "Contact" ORDER BY email').all().map((r: any) => ({ ...r }));
  const rows = [
    { email: 'jane@acme.com', emailValidation: 'VALID' },
    { email: 'catchall@acme.com', emailValidation: 'RISKY' },
    { email: 'bad@acme.com', emailValidation: 'INVALID' },
    { email: 'typo@gmial.com', emailValidation: 'VALID' },
    { email: 'x@nomail.com' },
    { email: 'y@down.com' },
    { email: 'info@acme.com' },
    { email: 'z@mailinator.com' },
    { email: 'out@nomail.com', status: 'UNSUBSCRIBED' },
  ];

  it('leaves invalid, role and throwaway rows out and counts them', async () => {
    DNS['mailinator.com MX'] = DNS['acme.com MX'];
    const result = await importContactBatch(records(rows));
    expect(result.leftOut).toEqual({ verifier: 1, typo: 1, no_mx: 1, role: 1, disposable: 1 });
    expect(saved()).toEqual([
      { email: 'catchall@acme.com', emailValidation: 'RISKY' },
      { email: 'jane@acme.com', emailValidation: 'VALID' },
      { email: 'out@nomail.com', emailValidation: 'INVALID' },
      { email: 'y@down.com', emailValidation: 'UNCHECKED' },
    ]);
    // one lookup per domain
    expect(asked.filter((a) => a === 'acme.com MX')).toHaveLength(1);
  });

  it('includes role and throwaway rows when told to, marked risky', async () => {
    const result = await importContactBatch(records(rows), { includeRisky: true });
    expect(result.leftOut).toEqual({ verifier: 1, typo: 1, no_mx: 1 });
    expect(saved()).toContainEqual({ email: 'info@acme.com', emailValidation: 'RISKY' });
    expect(saved()).toContainEqual({ email: 'z@mailinator.com', emailValidation: 'RISKY' });
  });

  it('does not check or drop a contact that is already in the list', async () => {
    await importContactBatch(records([{ email: 'info@acme.com' }]), { includeRisky: true });
    const result = await importContactBatch(records([{ email: 'info@acme.com', firstName: 'A' }]));
    expect(result).toMatchObject({ updated: 1, leftOut: {} });
  });
});
