import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

/** Values present in the list, with counts, for filter menus and segment rules. */
async function handleGET() {
  const [countries, sources, validation, timezones] = await Promise.all([
    db.contact.groupBy({ by: ['country'], _count: { _all: true } }),
    db.contact.groupBy({ by: ['source'], _count: { _all: true } }),
    db.contact.groupBy({ by: ['emailValidation'], _count: { _all: true } }),
    db.contact.groupBy({ by: ['timezone'], _count: { _all: true } }),
  ]);
  const list = (rows: Array<{ _count: { _all: number } } & Record<string, any>>, key: string) =>
    rows
      .filter((r) => r[key])
      .map((r) => ({ value: String(r[key]), count: r._count._all }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));

  return NextResponse.json({
    success: true,
    countries: list(countries, 'country'),
    sources: list(sources, 'source'),
    validation: list(validation, 'emailValidation'),
    timezones: list(timezones, 'timezone'),
  });
}

export const GET = route('read', handleGET);
