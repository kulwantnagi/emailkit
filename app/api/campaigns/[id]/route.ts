import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const broadcast = await db.broadcast.findUnique({
    where: { id },
    include: {
      segment: true,
      recipients: {
        take: 100,
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!broadcast) {
    return NextResponse.json({ success: false, error: 'Broadcast not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: broadcast });
}

async function handleDELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await db.broadcast.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Broadcast deleted' });
}

export const GET = route('read', handleGET);
export const DELETE = route('campaigns:send', handleDELETE);
