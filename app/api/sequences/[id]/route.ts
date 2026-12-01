import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const sequence = await db.sequence.findUnique({
    where: { id },
    include: {
      emails: {
        orderBy: { order: 'asc' },
      },
      subscribers: {
        take: 50,
        orderBy: { createdAt: 'desc' },
        include: {
          contact: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              status: true,
              engagementScore: true,
            },
          },
        },
      },
      _count: {
        select: {
          emails: true,
          subscribers: true,
        },
      },
    },
  });

  if (!sequence) {
    return NextResponse.json({ success: false, error: 'Sequence not found' }, { status: 404 });
  }

  const activeSubscribersCount = await db.sequenceSubscriber.count({
    where: { sequenceId: id, status: 'ACTIVE' },
  });

  const completedSubscribersCount = await db.sequenceSubscriber.count({
    where: { sequenceId: id, status: 'COMPLETED' },
  });

  return NextResponse.json({
    success: true,
    data: {
      ...sequence,
      activeSubscribersCount,
      completedSubscribersCount,
    },
  });
}

async function handlePUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const { name, description, status } = body;

  const updated = await db.sequence.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(description !== undefined ? { description: description?.trim() || null } : {}),
      ...(status !== undefined ? { status } : {}),
    },
  });

  return NextResponse.json({ success: true, data: updated });
}

async function handleDELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await db.sequence.delete({
    where: { id },
  });

  return NextResponse.json({ success: true, message: 'Sequence deleted successfully' });
}

export const GET = route('read', handleGET);
export const PUT = route('content:write', handlePUT);
export const DELETE = route('content:write', handleDELETE);
