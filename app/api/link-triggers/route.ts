import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET() {
  const triggers = await db.linkTrigger.findMany({
    orderBy: { createdAt: 'desc' },
  });

  // Populate tag info for display
  const tagIds = triggers.map((t) => t.targetTagId).filter(Boolean) as string[];
  const tags = await db.tag.findMany({
    where: { id: { in: tagIds } },
  });
  const tagMap = new Map(tags.map((t) => [t.id, t]));

  const enriched = triggers.map((t) => ({
    ...t,
    tag: t.targetTagId ? tagMap.get(t.targetTagId) || null : null,
  }));

  return NextResponse.json({ success: true, data: enriched });
}

async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const { name, targetUrl, actionType = 'ADD_TAG', targetTagId } = body;

  if (!name || !targetUrl) {
    return NextResponse.json({
      success: false,
      error: 'Name and Target URL are required',
    }, { status: 400 });
  }

  const trigger = await db.linkTrigger.create({
    data: {
      name,
      targetUrl,
      actionType,
      targetTagId: targetTagId || null,
    },
  });

  return NextResponse.json({ success: true, data: trigger }, { status: 201 });
}

export const GET = route('read', handleGET);
export const POST = route('automations:write', handlePOST);
