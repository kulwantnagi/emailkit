import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// The MX cache and the import's left-out rules, through the real Prisma client, on a SQLite file
// built from the migrations.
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

let folder = '';
let prisma: PrismaClient;
beforeAll(() => {
  if (!sqlite) return;
  folder = mkdtempSync(join(tmpdir(), 'emailkit-mx-'));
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
beforeEach(() => {
  asked = [];
  vi.stubGlobal('fetch', fakeFetch);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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

describe.skipIf(!sqlite)('MX cache and import on real SQLite', () => {
  beforeEach(async () => {
    await prisma.domainCheck.deleteMany();
    await prisma.contact.deleteMany();
    await prisma.suppression.deleteMany();
  });

  const at = (iso: string) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(iso));
  };
  const row = (domain: string) => prisma.domainCheck.findUnique({ where: { domain } });

  it('caches an answer for 7 days and never caches an error', async () => {
    at('2026-12-01T10:00:00.000Z');
    expect(await cachedMxLookup('acme.com')).toBe(true);
    expect(await cachedMxLookup('acme.com')).toBe(true);
    expect(asked).toEqual(['acme.com MX']);

    at('2026-12-09T10:00:00.000Z');
    expect(await cachedMxLookup('acme.com')).toBe(true);
    expect(asked).toHaveLength(2);
    expect((await row('acme.com'))!.checkedAt).toEqual(new Date('2026-12-09T10:00:00.000Z'));

    expect(await cachedMxLookup('down.com')).toBeNull();
    expect(await row('down.com')).toBeNull();
  });

  it('stores checkedAt the way Prisma does, so it reads back and sorts with Prisma-written rows', async () => {
    at('2026-12-03T10:00:00.000Z');
    await cachedMxLookup('nomail.com');
    await prisma.domainCheck.create({ data: { domain: 'prisma.com', hasMx: true, checkedAt: new Date('2026-12-02T10:00:00.000Z') } });
    at('2026-12-01T10:00:00.000Z');
    await cachedMxLookup('acme.com');

    const saved = await row('nomail.com');
    expect(saved).toMatchObject({ hasMx: false, checkedAt: new Date('2026-12-03T10:00:00.000Z') });
    const ordered = await prisma.domainCheck.findMany({ orderBy: { checkedAt: 'asc' } });
    expect(ordered.map((r) => r.domain)).toEqual(['acme.com', 'prisma.com', 'nomail.com']);
    const types = await prisma.$queryRawUnsafe<Array<{ t: string }>>('SELECT DISTINCT typeof("checkedAt") AS t FROM "DomainCheck"');
    expect(types).toHaveLength(1);
  });

  it('refreshing an answer keeps the other columns', async () => {
    const failedAt = new Date('2026-11-01T00:00:00.000Z');
    await prisma.domainCheck.create({ data: { domain: 'acme.com', checkedAt: failedAt, failedAt, registeredAt: failedAt } });
    expect(await cachedMxLookup('acme.com')).toBe(true);
    // A mail server again, so the earlier failure no longer counts.
    expect(await row('acme.com')).toMatchObject({ hasMx: true, failedAt: null, registeredAt: failedAt });
  });

  const records = (rows: Array<Record<string, unknown>>) => rows.map((r) => sanitizeRecord(r)!);
  const saved = () => prisma.contact.findMany({ select: { email: true, emailValidation: true }, orderBy: { email: 'asc' } });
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
    expect(await saved()).toEqual([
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
    expect(await saved()).toContainEqual({ email: 'info@acme.com', emailValidation: 'RISKY' });
    expect(await saved()).toContainEqual({ email: 'z@mailinator.com', emailValidation: 'RISKY' });
  });

  it('does not check or drop a contact that is already in the list', async () => {
    await importContactBatch(records([{ email: 'info@acme.com' }]), { includeRisky: true });
    const result = await importContactBatch(records([{ email: 'info@acme.com', firstName: 'A' }]));
    expect(result).toMatchObject({ updated: 1, leftOut: {} });
  });
});
