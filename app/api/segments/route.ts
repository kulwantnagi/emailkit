import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { buildSegmentWhereClause } from '@/lib/segments/resolver';
import { route } from '@/lib/http/route';

async function handleGET() {
  const segments = await db.audienceSegment.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: {
        select: { broadcasts: true },
      },
    },
  });

  // Compute dynamic subscriber counts for each segment according to its filterConfig
  const segmentsWithCounts = await Promise.all(
    segments.map(async (seg) => {
      try {
        const where = buildSegmentWhereClause(seg.filterConfig);
        const subscriberCount = await db.contact.count({ where });
        return {
          ...seg,
          subscriberCount,
        };
      } catch {
        return {
          ...seg,
          subscriberCount: 0,
        };
      }
    })
  );

  return NextResponse.json({ success: true, data: segmentsWithCounts });
}

async function handlePOST(req: NextRequest) {
  const { name, description, filterConfig } = await req.json();

  if (!name || !name.trim()) {
    return NextResponse.json({ success: false, error: 'Segment name is required' }, { status: 400 });
  }

  const segment = await db.audienceSegment.create({
    data: {
      name: name.trim(),
      description: description?.trim() || null,
      filterConfig: filterConfig || {},
    },
  });

  // Calculate initial count
  const where = buildSegmentWhereClause(segment.filterConfig);
  const subscriberCount = await db.contact.count({ where });

  return NextResponse.json({
    success: true,
    data: {
      ...segment,
      subscriberCount,
    },
  });
}

async function handleDELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ success: false, error: 'Segment ID required' }, { status: 400 });
  }

  await db.audienceSegment.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Segment deleted' });
}

export const GET = route('read', handleGET);
export const POST = route('audience:write', handlePOST);
export const DELETE = route('audience:write', handleDELETE);
