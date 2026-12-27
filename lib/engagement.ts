import { db } from '@/lib/db';

export interface EngagementResult {
  score: number; // 1 to 5 stars
  isCold: boolean;
  lastEngagedAt: Date | null;
  reason: string;
}

/**
 * Calculates Kit-style 1-5 star subscriber engagement:
 * 5 Stars: Activity within last 14 days OR brand new subscriber (<14 days old)
 * 4 Stars: Activity within last 15-30 days
 * 3 Stars: Activity within last 31-60 days
 * 2 Stars: Activity within last 61-90 days
 * 1 Star: Cold (>90 days inactive or >30 days with 0 opens/clicks)
 */
export function calculateEngagementScore(
  lastEngagedAt: Date | null,
  createdAt: Date
): EngagementResult {
  const now = new Date().getTime();
  const createdTime = new Date(createdAt).getTime();
  const daysSinceCreated = Math.floor((now - createdTime) / (1000 * 60 * 60 * 24));

  if (!lastEngagedAt) {
    // Subscriber has never opened or clicked
    if (daysSinceCreated <= 14) {
      return { score: 5, isCold: false, lastEngagedAt: null, reason: 'New subscriber (<14 days)' };
    }
    if (daysSinceCreated <= 30) {
      return { score: 3, isCold: false, lastEngagedAt: null, reason: 'New subscriber (15-30 days, no activity yet)' };
    }
    return { score: 1, isCold: true, lastEngagedAt: null, reason: 'Cold (>30 days with no opens or clicks)' };
  }

  const engagedTime = new Date(lastEngagedAt).getTime();
  const daysSinceEngaged = Math.floor((now - engagedTime) / (1000 * 60 * 60 * 24));

  if (daysSinceEngaged <= 14) {
    return { score: 5, isCold: false, lastEngagedAt, reason: 'Highly active (last 14 days)' };
  }
  if (daysSinceEngaged <= 30) {
    return { score: 4, isCold: false, lastEngagedAt, reason: 'Active (15-30 days ago)' };
  }
  if (daysSinceEngaged <= 60) {
    return { score: 3, isCold: false, lastEngagedAt, reason: 'Moderate (31-60 days ago)' };
  }
  if (daysSinceEngaged <= 90) {
    return { score: 2, isCold: false, lastEngagedAt, reason: 'At risk (61-90 days ago)' };
  }

  return { score: 1, isCold: true, lastEngagedAt, reason: 'Cold (>90 days without activity)' };
}

/**
 * Re-evaluates engagement for every contact in two set-based statements, so it works
 * for any list size within D1's per-request query limit. The SQL mirrors
 * calculateEngagementScore's thresholds (whole days since the last open, or since sign-up).
 */
export async function refreshAllEngagementScores() {
  // Latest open from campaigns and from logged sequence/workflow emails.
  await db.$executeRawUnsafe(`
    UPDATE "Contact" SET "lastEngagedAt" = o.m
    FROM (
      SELECT "contactId", MAX("openedAt") AS m FROM (
        SELECT "contactId", "openedAt" FROM "BroadcastRecipient" WHERE "openedAt" IS NOT NULL
        UNION ALL
        SELECT "contactId", "openedAt" FROM "EmailLog" WHERE "openedAt" IS NOT NULL AND "contactId" IS NOT NULL
      ) GROUP BY "contactId"
    ) AS o
    WHERE o."contactId" = "Contact"."id"
      AND ("Contact"."lastEngagedAt" IS NULL OR o.m > "Contact"."lastEngagedAt")`);

  const updatedCount = await db.$executeRawUnsafe(`
    UPDATE "Contact" SET "engagementScore" = CASE
      WHEN "lastEngagedAt" IS NULL THEN CASE
        WHEN CAST(julianday('now') - julianday("createdAt") AS INTEGER) <= 14 THEN 5
        WHEN CAST(julianday('now') - julianday("createdAt") AS INTEGER) <= 30 THEN 3
        ELSE 1 END
      WHEN CAST(julianday('now') - julianday("lastEngagedAt") AS INTEGER) <= 14 THEN 5
      WHEN CAST(julianday('now') - julianday("lastEngagedAt") AS INTEGER) <= 30 THEN 4
      WHEN CAST(julianday('now') - julianday("lastEngagedAt") AS INTEGER) <= 60 THEN 3
      WHEN CAST(julianday('now') - julianday("lastEngagedAt") AS INTEGER) <= 90 THEN 2
      ELSE 1 END`);

  return { updatedCount };
}

/**
 * Updates a single contact's engagement timestamp when an open or click occurs
 */
export async function touchContactEngagement(contactId: string) {
  try {
    const contact = await db.contact.findUnique({
      where: { id: contactId },
      select: { createdAt: true },
    });
    if (!contact) return;

    const now = new Date();
    const { score } = calculateEngagementScore(now, contact.createdAt);

    await db.contact.update({
      where: { id: contactId },
      data: {
        lastEngagedAt: now,
        engagementScore: score,
      },
    });
  } catch (err) {
    console.error('Error touching contact engagement:', err);
  }
}

/**
 * Answers a list-cleanup email and wakes a DORMANT contact. Only for an open or click proven to come from
 * the contact's own email (a tracking id or a signed link), never a machine's.
 */
export async function wakeContact(contactId: string) {
  try {
    await db.contact.updateMany({ where: { id: contactId }, data: { lastChanceSentAt: null } });
    await db.contact.updateMany({ where: { id: contactId, status: 'DORMANT' }, data: { status: 'SUBSCRIBED' } });
  } catch (err) {
    console.error('Error waking contact:', err);
  }
}
