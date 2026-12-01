import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { route, type RouteUser } from '@/lib/http/route';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { clientAddress } from '@/lib/http/rate-limit';

const COLUMNS = [
  'email', 'firstName', 'lastName', 'phone', 'status', 'tags', 'source', 'country', 'region', 'city',
  'timezone', 'emailValidation', 'engagementScore', 'lastEngagedAt', 'createdAt', 'externalId',
] as const;

function cell(value: unknown): string {
  const s = value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value);
  // Neutralise spreadsheet formulas, then quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The whole list as CSV, built in one query (tags joined in SQL). */
async function handleGET(req: NextRequest, _ctx: any, user: RouteUser) {
  const rows = await db.$queryRawUnsafe<Array<Record<string, unknown>>>(`
    SELECT c."email", c."firstName", c."lastName", c."phone", c."status",
           (SELECT group_concat(t."name", ', ') FROM "ContactTag" ct JOIN "Tag" t ON t."id" = ct."tagId" WHERE ct."contactId" = c."id") AS "tags",
           c."source", c."country", c."region", c."city", c."timezone", c."emailValidation",
           c."engagementScore", c."lastEngagedAt", c."createdAt", c."externalId"
      FROM "Contact" c ORDER BY c."createdAt" DESC`);

  logAuditEvent({
    action: 'CONTACTS_EXPORT',
    actorId: user.id,
    actorEmail: user.email,
    details: { count: rows.length },
    ip: clientAddress(req.headers),
  });

  const lines = [COLUMNS.join(',')];
  for (const row of rows) lines.push(COLUMNS.map((c) => cell(row[c])).join(','));

  return new NextResponse(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="subscribers_${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}

export const GET = route('audience:write', handleGET);
