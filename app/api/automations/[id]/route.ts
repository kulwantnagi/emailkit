import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { compileGraph } from '@/lib/workflows/graph';
import { route } from '@/lib/http/route';

async function handleGET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const workflow = await db.workflow.findUnique({
    where: { id },
    include: {
      steps: { orderBy: { stepNumber: 'asc' } },
      runs: {
        take: 15,
        orderBy: { startedAt: 'desc' },
        include: {
          logs: { orderBy: { stepNumber: 'asc' } },
          contact: true,
        },
      },
    },
  });

  if (!workflow) {
    return NextResponse.json({ success: false, error: 'Workflow not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: workflow });
}

async function handlePUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();
  const { name, description, status, triggerConfig } = body;
  let { triggerType, steps } = body;
  let warnings: string[] = [];

  // Canvas-built workflows are compiled here, so the executor's step format has one owner.
  if (Array.isArray(triggerConfig?.canvasNodes)) {
    const compiled = compileGraph(triggerConfig.canvasNodes, triggerConfig.canvasEdges || []);
    triggerType = compiled.triggerType;
    steps = compiled.steps;
    warnings = compiled.warnings;
  }

  // Keep debug data the webhook route records, which the editor doesn't round-trip.
  const existing = await db.workflow.findUnique({ where: { id }, select: { triggerConfig: true } });
  const prev = (existing?.triggerConfig as Record<string, any>) || {};
  const mergedTriggerConfig = {
    lastWebhookReceivedAt: prev.lastWebhookReceivedAt,
    lastWebhookPayload: prev.lastWebhookPayload,
    lastWebhookContact: prev.lastWebhookContact,
    ...(triggerConfig || {}),
  };

  const updated = await db.$transaction(async (tx) => {
    await tx.workflow.update({
      where: { id },
      data: {
        name,
        description,
        status,
        triggerType,
        triggerConfig: mergedTriggerConfig,
      },
    });

    if (Array.isArray(steps)) {
      await tx.workflowStep.deleteMany({ where: { workflowId: id } });
      await tx.workflowStep.createMany({
        data: steps.map((s: any, idx: number) => ({
          workflowId: id,
          stepNumber: s.stepNumber ?? idx + 1,
          stepType: s.stepType || 'ACTION',
          actionType: s.actionType,
          config: s.config || {},
        })),
      });
    }

    return tx.workflow.findUnique({
      where: { id },
      include: { steps: { orderBy: { stepNumber: 'asc' } } },
    });
  });

  return NextResponse.json({ success: true, data: updated, warnings });
}

async function handleDELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await db.workflow.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Workflow deleted' });
}

export const GET = route('read', handleGET);
export const PUT = route('automations:write', handlePUT);
export const DELETE = route('automations:write', handleDELETE);
