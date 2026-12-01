import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { Prisma } from '@prisma/client';
import { buildSegmentWhereClause } from '@/lib/segments/resolver';
import { audienceWhere, AudienceError } from '@/lib/segments/audience';
import { route } from '@/lib/http/route';

async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const { filterConfig, segmentId } = body;

  // Campaign composer: count exactly who the send would reach.
  if (body.audienceType) {
    let where;
    try {
      where = await audienceWhere(body);
    } catch (err) {
      if (err instanceof AudienceError) {
        return NextResponse.json({ success: true, recipientCount: 0, previewContacts: [], warning: err.message });
      }
      throw err;
    }
    return NextResponse.json({ success: true, ...(await countAndPreview(where)) });
  }

  // Segment builder: count segment members as configured (status rules included).
  let targetConfig = filterConfig || {};
  if (segmentId) {
    const seg = await db.audienceSegment.findUnique({ where: { id: segmentId } });
    if (seg?.filterConfig) {
      targetConfig = seg.filterConfig as Record<string, any>;
    }
  }

  const where = buildSegmentWhereClause(targetConfig);

  return NextResponse.json({ success: true, ...(await countAndPreview(where)) });
}

async function countAndPreview(where: Prisma.ContactWhereInput) {
  const [recipientCount, previewContacts] = await Promise.all([
    db.contact.count({ where }),
    db.contact.findMany({
      where,
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        createdAt: true,
      },
    }),
  ]);
  return { recipientCount, previewContacts };
}

export const POST = route('read', handlePOST);
