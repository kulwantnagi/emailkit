import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { contactIntake } from '@/lib/contacts/intake';
import { buildSegmentWhereClause } from '@/lib/segments/resolver';
import { route } from '@/lib/http/route';
import { displayReason } from '@/lib/deliverability/bounce-reasons';
import { anonymizeContactLogs, rememberOptOuts } from '@/lib/contacts/deletion';

async function handleGET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const contact = await db.contact.findUnique({
    where: { id },
    include: {
      tags: {
        include: {
          tag: true,
        },
      },
      broadcastRecipients: {
        include: {
          broadcast: {
            select: {
              id: true,
              title: true,
              subject: true,
              sentAt: true,
              senderName: true,
              senderEmail: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      },
      workflowRuns: {
        include: {
          workflow: {
            select: {
              id: true,
              name: true,
              status: true,
            },
          },
        },
        orderBy: { startedAt: 'desc' },
      },
    },
  });

  if (!contact) {
    return NextResponse.json({ success: false, error: 'Contact not found' }, { status: 404 });
  }

  // 1. Fetch form submissions for this contact
  const formSubmissions = await db.formSubmission.findMany({
    where: { email: contact.email.toLowerCase() },
    include: {
      form: {
        select: {
          id: true,
          name: true,
          type: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  // 2. Evaluate which Segments this contact currently belongs to
  const allSegments = await db.audienceSegment.findMany({
    orderBy: { name: 'asc' },
  });

  const matchingSegments = [];
  for (const seg of allSegments) {
    try {
      const segWhere = buildSegmentWhereClause(seg.filterConfig as any);
      const matches = await db.contact.count({
        where: {
          id: contact.id,
          AND: [segWhere],
        },
      });
      if (matches > 0) {
        matchingSegments.push({
          id: seg.id,
          name: seg.name,
          description: seg.description,
        });
      }
    } catch (e) {
      // Continue if a segment's criteria format has an issue
    }
  }

  // 3. Compute Engagement & Open Rates
  const totalSent = contact.broadcastRecipients.length;
  const totalDelivered = contact.broadcastRecipients.filter((r) => r.status !== 'FAILED').length;
  const totalOpened = contact.broadcastRecipients.filter(
    (r) => r.status === 'OPENED' || r.status === 'CLICKED' || r.openedAt !== null
  ).length;
  const totalClicked = contact.broadcastRecipients.filter(
    (r) => r.status === 'CLICKED'
  ).length;
  const openRate =
    totalDelivered > 0 ? ((totalOpened / totalDelivered) * 100).toFixed(1) : '0.0';

  // 4. Build unified Activity Timeline
  const activities: any[] = [];

  // Broadcast interactions
  contact.broadcastRecipients.forEach((r) => {
    activities.push({
      id: `email-sent-${r.id}`,
      type: 'EMAIL_SENT',
      title: r.broadcast.title || r.broadcast.subject,
      subject: r.broadcast.subject,
      status: r.status,
      date: r.deliveredAt || r.createdAt,
      // The provider's text is scrubbed here, so it never reaches the browser.
      error: displayReason(r.status, r.error),
      broadcastId: r.broadcast.id,
    });

    if (r.openedAt) {
      activities.push({
        id: `email-opened-${r.id}`,
        type: 'EMAIL_OPENED',
        title: `Opened: ${r.broadcast.title || r.broadcast.subject}`,
        subject: r.broadcast.subject,
        status: 'OPENED',
        date: r.openedAt,
        broadcastId: r.broadcast.id,
      });
    }
  });

  // Workflow runs
  contact.workflowRuns.forEach((wf) => {
    activities.push({
      id: `workflow-${wf.id}`,
      type: 'WORKFLOW_TRIGGERED',
      title: `Enrolled in ${wf.workflow.name}`,
      status: wf.status,
      date: wf.startedAt,
      workflowId: wf.workflow.id,
    });
  });

  // Form submissions
  formSubmissions.forEach((fs) => {
    activities.push({
      id: `form-${fs.id}`,
      type: 'FORM_SUBMITTED',
      title: `Signed up via ${fs.form.name}`,
      formType: fs.form.type,
      date: fs.createdAt,
      formId: fs.form.id,
    });
  });

  // Subscribed event
  activities.push({
    id: `subscribed-${contact.id}`,
    type: 'CONTACT_SUBSCRIBED',
    title: 'Subscribed to audience',
    date: contact.createdAt,
  });

  // Sort chronologically (newest first)
  activities.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // The relation carries the provider's raw error text; the scrubbed version is in `activities`.
  const { broadcastRecipients: _raw, ...safeContact } = contact;

  return NextResponse.json({
    success: true,
    data: {
      ...safeContact,
      stats: {
        totalSent,
        totalDelivered,
        totalOpened,
        totalClicked,
        openRate,
      },
      matchingSegments,
      activities,
    },
  });
}

async function handlePUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();
  const { firstName, lastName, phone, status, addTagId, removeTagId } = body;

  // Handle tag operations
  if (addTagId) {
    await contactIntake.tag(id, { id: addTagId }, { kind: 'API' });
  }

  if (removeTagId) {
    await contactIntake.untag(id, removeTagId);
  }

  // Waking a dormant contact by hand restarts the cleanup clock, or the next run would undo it.
  if (status === 'SUBSCRIBED') {
    await db.contact.updateMany({ where: { id, status: 'DORMANT' }, data: { lastEngagedAt: new Date() } });
    await db.contact.updateMany({ where: { id, status: { not: 'SUBSCRIBED' } }, data: { lastChanceSentAt: null } });
  }

  // Update base fields if present
  const updated = await db.contact.update({
    where: { id },
    data: {
      ...(firstName !== undefined ? { firstName: firstName?.trim() || null } : {}),
      ...(lastName !== undefined ? { lastName: lastName?.trim() || null } : {}),
      ...(phone !== undefined ? { phone: phone?.trim() || null } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      tags: {
        include: {
          tag: true,
        },
      },
    },
  });

  return NextResponse.json({ success: true, data: updated });
}

async function handleDELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  await rememberOptOuts([id]);
  await anonymizeContactLogs([id]);
  await db.contact.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Contact deleted successfully' });
}

export const GET = route('read', handleGET);
export const PUT = route('audience:write', handlePUT);
export const DELETE = route('audience:write', handleDELETE);
