import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const trigger = await db.linkTrigger.findUnique({
    where: { id },
  });

  if (!trigger) {
    return NextResponse.json({ success: false, error: 'Link trigger not found' }, { status: 404 });
  }

  let tag = null;
  if (trigger.targetTagId) {
    tag = await db.tag.findUnique({ where: { id: trigger.targetTagId } });
  }

  return NextResponse.json({ success: true, data: { ...trigger, tag } });
}

async function handlePUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const { name, targetUrl, actionType, targetTagId } = body;

  const updated = await db.linkTrigger.update({
    where: { id },
    data: {
      ...(name ? { name } : {}),
      ...(targetUrl ? { targetUrl } : {}),
      ...(actionType ? { actionType } : {}),
      targetTagId: targetTagId !== undefined ? targetTagId : undefined,
    },
  });

  return NextResponse.json({ success: true, data: updated });
}

async function handleDELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await db.linkTrigger.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Link trigger deleted' });
}

export const GET = route('read', handleGET);
export const PUT = route('automations:write', handlePUT);
export const DELETE = route('automations:write', handleDELETE);
