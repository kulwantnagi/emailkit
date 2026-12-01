import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sequenceStepDueAt } from '@/lib/scheduling/delay';
import { route } from '@/lib/http/route';

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: sequenceId } = await params;
  const subscribers = await db.sequenceSubscriber.findMany({
    where: { sequenceId },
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
  });

  return NextResponse.json({ success: true, data: subscribers });
}

async function handlePOST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: sequenceId } = await params;
  const body = await req.json();
  const { contactId, contactIds } = body;

  const sequence = await db.sequence.findUnique({
    where: { id: sequenceId },
    include: { emails: { orderBy: { order: 'asc' }, take: 1 } },
  });

  if (!sequence) {
    return NextResponse.json({ success: false, error: 'Sequence not found' }, { status: 404 });
  }

  const firstEmail = sequence.emails[0];
  const nextSendAt = sequenceStepDueAt(firstEmail, new Date());

  const idsToEnroll: string[] = contactIds || (contactId ? [contactId] : []);

  if (idsToEnroll.length === 0) {
    return NextResponse.json({ success: false, error: 'Contact ID(s) required' }, { status: 400 });
  }

  let enrolledCount = 0;
  for (const cid of idsToEnroll) {
    await db.sequenceSubscriber.upsert({
      where: {
        sequenceId_contactId: {
          sequenceId,
          contactId: cid,
        },
      },
      create: {
        sequenceId,
        contactId: cid,
        currentStep: 0,
        status: 'ACTIVE',
        nextSendAt,
      },
      update: {
        status: 'ACTIVE',
        currentStep: 0,
        nextSendAt,
      },
    });
    enrolledCount++;
  }

  return NextResponse.json({
    success: true,
    message: `Enrolled ${enrolledCount} subscriber(s) into sequence.`,
    enrolledCount,
  });
}

async function handleDELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: sequenceId } = await params;
  const { searchParams } = new URL(req.url);
  const contactId = searchParams.get('contactId');

  if (!contactId) {
    return NextResponse.json({ success: false, error: 'contactId parameter required' }, { status: 400 });
  }

  await db.sequenceSubscriber.deleteMany({
    where: {
      sequenceId,
      contactId,
    },
  });

  return NextResponse.json({ success: true, message: 'Subscriber removed from sequence' });
}

export const GET = route('read', handleGET);
export const POST = route('campaigns:send', handlePOST);
export const DELETE = route('content:write', handleDELETE);
