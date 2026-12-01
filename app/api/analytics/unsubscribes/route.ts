import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';
import { breakdown, rate } from '@/lib/analytics/reports';
import { PREFERRED_FREQUENCIES, UNSUBSCRIBE_REASONS } from '@/lib/contacts/unsubscribe-feedback';

/** What people said on the unsubscribe page. */
async function handleGET() {
  const [unsubscribed, responses, byReason, byFrequency, comments] = await Promise.all([
    db.contact.count({ where: { status: 'UNSUBSCRIBED' } }),
    db.unsubscribeFeedback.count(),
    db.unsubscribeFeedback.groupBy({ by: ['reason'], _count: { _all: true } }),
    db.unsubscribeFeedback.groupBy({
      by: ['preferredFrequency'],
      where: { preferredFrequency: { not: null } },
      _count: { _all: true },
    }),
    db.unsubscribeFeedback.findMany({
      where: { comment: { not: null } },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      select: { id: true, reason: true, comment: true, updatedAt: true, contact: { select: { email: true } } },
    }),
  ]);

  const reasonLabel = new Map<string, string>(UNSUBSCRIBE_REASONS.map((r) => [r.key, r.label]));

  return NextResponse.json({
    success: true,
    data: {
      unsubscribed,
      responses,
      responseRate: rate(responses, unsubscribed),
      reasons: breakdown(UNSUBSCRIBE_REASONS, Object.fromEntries(byReason.map((g) => [g.reason, g._count._all]))),
      frequencies: breakdown(
        PREFERRED_FREQUENCIES,
        Object.fromEntries(byFrequency.map((g) => [g.preferredFrequency as string, g._count._all]))
      ),
      comments: comments.map((c) => ({
        id: c.id,
        email: c.contact.email,
        reason: reasonLabel.get(c.reason) ?? c.reason,
        comment: c.comment,
        at: c.updatedAt,
      })),
    },
  });
}

export const GET = route('read', handleGET);
