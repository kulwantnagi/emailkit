import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { HttpError, route } from '@/lib/http/route';
import { normalizeEmail } from '@/lib/contacts/unsubscribe-feedback';
import { suppress } from '@/lib/contacts/suppression';

/**
 * Suppression list: addresses that are never emailed and never re-added by an import.
 * GET            counts by reason and the most recent entries (?q= searches, ?format=csv exports)
 * POST {email}   adds an address by hand
 * DELETE ?email= removes one
 */
async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  if (searchParams.get('format') === 'csv') {
    const rows = await db.suppression.findMany({ orderBy: { createdAt: 'desc' }, take: 50000 });
    const cell = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const csv = ['email,reason,added']
      .concat(rows.map((r) => [cell(r.email), cell(r.reason), cell(r.createdAt.toISOString())].join(',')))
      .join('\n');
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="suppression-list.csv"',
      },
    });
  }

  const [total, grouped, entries] = await Promise.all([
    db.suppression.count(),
    db.suppression.groupBy({ by: ['reason'], _count: { _all: true } }),
    db.suppression.findMany({
      where: q ? { email: { contains: q } } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 25,
    }),
  ]);

  return NextResponse.json({
    success: true,
    total,
    byReason: Object.fromEntries(grouped.map((g) => [g.reason, g._count._all])),
    entries,
  });
}

async function handlePOST(req: NextRequest) {
  const email = normalizeEmail((await req.json())?.email);
  if (!email) throw new HttpError(400, 'Enter a valid email address.');

  await suppress(email, 'MANUAL');
  // Someone on the list today must stop receiving mail straight away.
  await db.contact.updateMany({ where: { email, status: { in: ['SUBSCRIBED', 'PENDING', 'DORMANT'] } }, data: { status: 'UNSUBSCRIBED' } });
  return NextResponse.json({ success: true });
}

async function handleDELETE(req: NextRequest) {
  const email = normalizeEmail(new URL(req.url).searchParams.get('email'));
  if (!email) throw new HttpError(400, 'Enter a valid email address.');
  const lifted = await db.suppression.findUnique({ where: { email }, select: { reason: true } });
  // Marked first, so the full-mailbox sweep cannot retire the address again on the bounces already seen.
  if (lifted?.reason === 'BOUNCED') {
    await db.contact.updateMany({ where: { email }, data: { bouncesClearedAt: new Date() } });
  }
  await db.suppression.deleteMany({ where: { email } });
  return NextResponse.json({ success: true });
}

export const GET = route('settings:manage', handleGET);
export const POST = route('settings:manage', handlePOST);
export const DELETE = route('settings:manage', handleDELETE);
