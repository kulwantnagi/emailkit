import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route } from '@/lib/http/route';
import { APP_NAME } from '@/lib/config/app';

async function handleGET() {
  const workflows = await db.workflow.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      steps: { orderBy: { stepNumber: 'asc' } },
      _count: {
        select: { runs: true },
      },
    },
  });

  return NextResponse.json({ success: true, data: workflows });
}

async function handlePOST(req: NextRequest) {
  const { name, triggerType, description } = await req.json();

  const workflow = await db.workflow.create({
    data: {
      name: name || 'New Workflow Automation',
      description: description || null,
      triggerType: triggerType || 'WEBHOOK',
      status: 'DRAFT',
      steps: {
        create: [
          {
            stepNumber: 1,
            stepType: 'TRIGGER',
            actionType: triggerType || 'WEBHOOK',
            config: {},
          },
          {
            stepNumber: 2,
            stepType: 'ACTION',
            actionType: 'SEND_EMAIL',
            config: {
              emailSubject: `Welcome to ${APP_NAME}! 🎉`,
              emailBody: '<p>Hi {{firstName}},</p><p>Thank you for joining us!</p>',
            },
          },
        ],
      },
    },
    include: {
      steps: true,
    },
  });

  return NextResponse.json({ success: true, data: workflow });
}

export const GET = route('read', handleGET);
export const POST = route('automations:write', handlePOST);
