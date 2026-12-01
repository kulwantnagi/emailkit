import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';

async function handleGET() {
  const rules = await db.automationRule.findMany({
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ success: true, data: rules });
}

async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const { name, triggerType, triggerConfig, actionType, actionConfig } = body;

  if (!name?.trim()) {
    return NextResponse.json({ success: false, error: 'Rule name is required' }, { status: 400 });
  }
  if (!triggerType || !actionType) {
    return NextResponse.json({ success: false, error: 'Trigger type and action type are required' }, { status: 400 });
  }

  const rule = await db.automationRule.create({
    data: {
      name: name.trim(),
      triggerType,
      triggerConfig: triggerConfig || {},
      actionType,
      actionConfig: actionConfig || {},
      isActive: true,
    },
  });

  return NextResponse.json({ success: true, data: rule });
}

export const GET = route('read', handleGET);
export const POST = route('automations:write', handlePOST);
