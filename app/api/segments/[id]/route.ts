import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { buildSegmentWhereClause } from '@/lib/segments/resolver';
import { route } from '@/lib/http/route';

async function handleGET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const segment = await db.audienceSegment.findUnique({
    where: { id },
    include: {
      _count: { select: { broadcasts: true } },
    },
  });

  if (!segment) {
    return NextResponse.json({ success: false, error: 'Segment not found' }, { status: 404 });
  }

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

async function handlePUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { name, description, filterConfig } = body;

  const segment = await db.audienceSegment.update({
    where: { id },
    data: {
      name: name !== undefined ? name.trim() : undefined,
      description: description !== undefined ? description?.trim() || null : undefined,
      filterConfig: filterConfig !== undefined ? filterConfig : undefined,
    },
  });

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

async function handleDELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await db.audienceSegment.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Segment deleted successfully' });
}

export const GET = route('read', handleGET);
export const PUT = route('audience:write', handlePUT);
export const DELETE = route('audience:write', handleDELETE);
