import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const rule = await db.automationRule.findUnique({
    where: { id },
  });

  if (!rule) {
    return NextResponse.json({ success: false, error: 'Rule not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: rule });
}

async function handlePUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const { name, triggerType, triggerConfig, actionType, actionConfig, isActive } = body;

  const updated = await db.automationRule.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name: name.trim() } : {}),
      ...(triggerType !== undefined ? { triggerType } : {}),
      ...(triggerConfig !== undefined ? { triggerConfig } : {}),
      ...(actionType !== undefined ? { actionType } : {}),
      ...(actionConfig !== undefined ? { actionConfig } : {}),
      ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
    },
  });

  return NextResponse.json({ success: true, data: updated });
}

async function handleDELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await db.automationRule.delete({
    where: { id },
  });

  return NextResponse.json({ success: true, message: 'Automation rule deleted successfully' });
}

export const GET = route('read', handleGET);
export const PUT = route('automations:write', handlePUT);
export const DELETE = route('automations:write', handleDELETE);
