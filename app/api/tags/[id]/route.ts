import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handlePUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { name, color } = await req.json();

  const tag = await db.tag.update({
    where: { id },
    data: {
      name: name !== undefined ? name.trim() : undefined,
      color: color !== undefined ? color : undefined,
    },
    include: {
      _count: { select: { contacts: true } },
    },
  });

  return NextResponse.json({ success: true, data: tag });
}

async function handleDELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await db.tag.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Tag deleted successfully' });
}

export const PUT = route('audience:write', handlePUT);
export const DELETE = route('audience:write', handleDELETE);
