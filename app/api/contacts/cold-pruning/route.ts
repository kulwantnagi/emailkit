import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET() {
  // Find cold subscribers: score === 1, or status === SUBSCRIBED and created > 30 days ago with no opens
  const coldSubscribers = await db.contact.findMany({
    where: {
      engagementScore: 1,
      status: 'SUBSCRIBED',
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      createdAt: true,
      lastEngagedAt: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });

  const totalColdCount = await db.contact.count({
    where: {
      engagementScore: 1,
      status: 'SUBSCRIBED',
    },
  });

  return NextResponse.json({
    success: true,
    totalColdCount,
    subscribers: coldSubscribers,
  });
}

// Cold = one-star engagement and still subscribed. Every action runs as one set-based
// statement over that set, so it works for any list size within D1's query limit.
const COLD_SQL = `"engagementScore" = 1 AND "status" = 'SUBSCRIBED'`;

async function handlePOST(req: Request) {
  const body = await req.json();
  const { action, tagId, sequenceId } = body;

  const affected = await db.contact.count({ where: { engagementScore: 1, status: 'SUBSCRIBED' } });
  if (affected === 0) {
    return NextResponse.json({ success: true, affectedCount: 0, message: 'No cold subscribers found to process.' });
  }

  if (action === 'UNSUBSCRIBE') {
    const res = await db.contact.updateMany({
      where: { engagementScore: 1, status: 'SUBSCRIBED' },
      data: { status: 'UNSUBSCRIBED' },
    });
    return NextResponse.json({
      success: true,
      affectedCount: res.count,
      message: `Successfully unsubscribed ${res.count} cold subscribers.`,
    });
  }

  if (action === 'TAG') {
    let targetTagId = tagId;
    if (!targetTagId) {
      const coldTag = await db.tag.upsert({
        where: { name: 'Cold Subscribers' },
        create: { name: 'Cold Subscribers', color: '#94a3b8' },
        update: {},
      });
      targetTagId = coldTag.id;
    }
    await db.$executeRawUnsafe(
      `INSERT OR IGNORE INTO "ContactTag" ("contactId", "tagId") SELECT "id", ? FROM "Contact" WHERE ${COLD_SQL}`,
      targetTagId
    );
    return NextResponse.json({
      success: true,
      affectedCount: affected,
      message: `Successfully tagged ${affected} cold subscribers.`,
    });
  }

  if (action === 'SEQUENCE') {
    if (!sequenceId) {
      return NextResponse.json(
        { success: false, error: 'Sequence ID is required for re-engagement enrollment.' },
        { status: 400 }
      );
    }
    const now = new Date().toISOString();
    await db.$executeRawUnsafe(
      `INSERT INTO "SequenceSubscriber" ("id", "sequenceId", "contactId", "currentStep", "status", "nextSendAt", "createdAt", "updatedAt")
       SELECT lower(hex(randomblob(12))), ?1, "id", 0, 'ACTIVE', ?2, ?2, ?2 FROM "Contact" WHERE ${COLD_SQL}
       ON CONFLICT("sequenceId", "contactId") DO UPDATE SET "status" = 'ACTIVE', "currentStep" = 0, "nextSendAt" = ?2, "updatedAt" = ?2`,
      sequenceId,
      now
    );
    return NextResponse.json({
      success: true,
      affectedCount: affected,
      message: `Enrolled ${affected} subscribers into re-engagement sequence.`,
    });
  }

  if (action === 'DELETE') {
    // Cold contacts are still subscribed, so there are no opt-outs to remember first.
    const res = await db.contact.deleteMany({ where: { engagementScore: 1, status: 'SUBSCRIBED' } });
    return NextResponse.json({
      success: true,
      affectedCount: res.count,
      message: `Deleted ${res.count} cold subscribers.`,
    });
  }

  return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
}

export const GET = route('read', handleGET);
export const POST = route('audience:write', handlePOST);
