import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { contactIntake, normalizeEmail } from '@/lib/contacts/intake';
import { buildSegmentWhereClause } from '@/lib/segments/resolver';
import { Prisma } from '@prisma/client';
import { route } from '@/lib/http/route';
import { AddressRejectedError } from '@/lib/deliverability/address-check';
import { anonymizeContactLogs, rememberOptOuts } from '@/lib/contacts/deletion';

async function handleGET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const search = searchParams.get('search') || '';
  const tag = searchParams.get('tag'); // Tag name or ID
  const tagId = searchParams.get('tagId');
  const segmentId = searchParams.get('segmentId');
  const status = searchParams.get('status');
  const country = searchParams.get('country');
  const source = searchParams.get('source');
  const validation = searchParams.get('validation');
  const page = Math.max(1, Math.floor(Number(searchParams.get('page')) || 1));
  const pageSize = Math.min(200, Math.max(10, Math.floor(Number(searchParams.get('pageSize')) || 50)));

  let baseWhere: Prisma.ContactWhereInput = {};

  // 1. If segmentId is requested, resolve segment dynamic rules
  if (segmentId && segmentId !== 'ALL') {
    const segment = await db.audienceSegment.findUnique({
      where: { id: segmentId },
    });
    if (segment?.filterConfig) {
      baseWhere = buildSegmentWhereClause(segment.filterConfig);
    }
  }

  const andConditions: Prisma.ContactWhereInput[] = [];
  if (baseWhere && Object.keys(baseWhere).length > 0) {
    andConditions.push(baseWhere);
  }

  // 2. Search query (email, firstName, lastName)
  if (search.trim()) {
    andConditions.push({
      OR: [
        { email: { contains: search.trim() } },
        { firstName: { contains: search.trim() } },
        { lastName: { contains: search.trim() } },
      ],
    });
  }

  // 3. Status filter
  if (status && status !== 'ALL') {
    andConditions.push({ status });
  }

  // 4. Tag filter (by ID or name)
  if (tagId && tagId !== 'ALL') {
    andConditions.push({
      tags: {
        some: { tagId },
      },
    });
  } else if (tag && tag !== 'ALL') {
    andConditions.push({
      tags: {
        some: {
          tag: {
            name: tag,
          },
        },
      },
    });
  }

  // 5. Profile filters
  if (country && country !== 'ALL') {
    andConditions.push(country === 'NONE' ? { country: null } : { country });
  }
  if (source && source !== 'ALL') {
    andConditions.push(source === 'NONE' ? { source: null } : { source });
  }
  if (validation && validation !== 'ALL') {
    andConditions.push({ emailValidation: validation });
  }
  const score = Number(searchParams.get('score'));
  if (score >= 1 && score <= 5) {
    andConditions.push({ engagementScore: score });
  }

  const where: Prisma.ContactWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};

  const [contacts, filteredCount, totalCount, subscribedCount, unsubscribedCount] = await Promise.all([
    db.contact.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        tags: {
          include: {
            tag: true,
          },
        },
      },
    }),
    db.contact.count({ where }),
    db.contact.count(),
    db.contact.count({ where: { status: 'SUBSCRIBED' } }),
    db.contact.count({ where: { status: 'UNSUBSCRIBED' } }),
  ]);

  return NextResponse.json({
    success: true,
    data: contacts,
    stats: {
      total: totalCount,
      subscribed: subscribedCount,
      unsubscribed: unsubscribedCount,
      filteredCount,
    },
    pagination: {
      page,
      pageSize,
      total: filteredCount,
      pages: Math.max(1, Math.ceil(filteredCount / pageSize)),
    },
  });
}

async function handlePOST(req: NextRequest) {
  const body = await req.json();
  const { email, firstName, lastName, phone, status, tags, tagIds } = body;

  if (!normalizeEmail(email)) {
    return NextResponse.json({ success: false, error: 'A valid email is required' }, { status: 400 });
  }

  try {
    const { contact } = await contactIntake.capture(
      {
        email,
        firstName,
        lastName,
        phone,
        status,
        tagNames: Array.isArray(tags) ? tags : [],
        tagIds: Array.isArray(tagIds) ? tagIds : [],
      },
      { kind: 'API' }
    );
    return NextResponse.json({ success: true, data: contact });
  } catch (error) {
    if (!(error instanceof AddressRejectedError)) throw error;
    return NextResponse.json({ success: false, error: error.message, suggestion: error.suggestion, hint: error.hint }, { status: 422 });
  }
}

async function handleDELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  const ids = searchParams.get('ids');

  if (ids) {
    const idList = ids.split(',').filter(Boolean);
    await rememberOptOuts(idList);
    await anonymizeContactLogs(idList);
    await db.contact.deleteMany({ where: { id: { in: idList } } });
    return NextResponse.json({ success: true, message: `${idList.length} contacts deleted` });
  }

  if (!id) {
    return NextResponse.json({ success: false, error: 'Contact ID required' }, { status: 400 });
  }

  await rememberOptOuts([id]);
  await anonymizeContactLogs([id]);
  await db.contact.delete({ where: { id } });
  return NextResponse.json({ success: true, message: 'Contact deleted successfully' });
}

export const GET = route('read', handleGET);
export const POST = route('audience:write', handlePOST);
export const DELETE = route('audience:write', handleDELETE);
