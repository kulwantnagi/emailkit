import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const search = searchParams.get('search') || searchParams.get('q') || '';

  const tags = await db.tag.findMany({
    where: search.trim()
      ? {
          name: {
            contains: search.trim(),
          },
        }
      : undefined,
    orderBy: { name: 'asc' },
    include: {
      _count: {
        select: { contacts: true },
      },
    },
  });

  return NextResponse.json({ success: true, data: tags });
}

async function handlePOST(req: NextRequest) {
  const { name, color } = await req.json();
  if (!name || !name.trim()) {
    return NextResponse.json({ success: false, error: 'Tag name is required' }, { status: 400 });
  }

  const tag = await db.tag.upsert({
    where: { name: name.trim() },
    create: { name: name.trim(), color: color || '#6366f1' },
    update: { color: color || undefined },
    include: {
      _count: { select: { contacts: true } },
    },
  });

  return NextResponse.json({ success: true, data: tag });
}

async function handleDELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ success: false, error: 'Tag ID required' }, { status: 400 });
  }

  await db.tag.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Tag deleted successfully' });
}

export const GET = route('read', handleGET);
export const POST = route('audience:write', handlePOST);
export const DELETE = route('audience:write', handleDELETE);
