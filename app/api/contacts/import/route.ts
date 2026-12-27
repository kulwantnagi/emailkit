import { NextRequest, NextResponse } from 'next/server';
import { route, HttpError, type RouteUser } from '@/lib/http/route';
import { autoMap, mapRow, parseTags, sanitizeRecord, type ImportRecord } from '@/lib/contacts/import-mapping';
import { importContactBatch, MAX_IMPORT_BATCH } from '@/lib/contacts/bulk-import';
import { logAuditEvent } from '@/lib/audit/audit-logger';
import { clientAddress } from '@/lib/http/rate-limit';

/**
 * Imports one batch of contacts. The import screen maps columns in the browser and sends
 * ready records in batches; older clients may still send raw rows as `contacts`.
 */
async function handlePOST(req: NextRequest, _ctx: any, user: RouteUser) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Send a JSON body.');

  const now = new Date();
  let records: ImportRecord[] = [];
  let rejected = 0;

  if (Array.isArray(body.records)) {
    if (body.records.length > MAX_IMPORT_BATCH) {
      throw new HttpError(400, `Send at most ${MAX_IMPORT_BATCH} contacts per request.`);
    }
    for (const raw of body.records) {
      const rec = sanitizeRecord(raw, now);
      if (rec) records.push(rec);
      else rejected++;
    }
  } else if (Array.isArray(body.contacts)) {
    // Raw rows keyed by column name, mapped the same way the import screen would.
    if (body.contacts.length > MAX_IMPORT_BATCH) {
      throw new HttpError(400, `Send at most ${MAX_IMPORT_BATCH} contacts per request.`);
    }
    const headers = [...new Set(body.contacts.flatMap((c: any) => (c && typeof c === 'object' ? Object.keys(c) : [])))] as string[];
    const mapping = autoMap(headers);
    for (const raw of body.contacts) {
      const mapped = mapRow(raw || {}, mapping, { defaultSource: 'API import', now });
      if (mapped.ok) records.push(mapped.record);
      else rejected++;
    }
  } else {
    throw new HttpError(400, 'No contacts provided');
  }

  const extraTags = [
    ...(Array.isArray(body.extraTags) ? body.extraTags : []),
    ...(Array.isArray(body.defaultTags) ? body.defaultTags : []),
  ].flatMap((t: unknown) => parseTags(t)).slice(0, 10);

  const result = await importContactBatch(records, {
    extraTags,
    updateExisting: body.updateExisting !== false,
    includeRisky: body.includeRisky === true,
    now,
  });

  logAuditEvent({
    action: 'CONTACTS_IMPORT',
    actorId: user.id,
    actorEmail: user.email,
    ip: clientAddress(req.headers),
    details: {
      created: result.created,
      updated: result.updated,
      unchanged: result.unchanged,
      unsubscribed: result.unsubscribed,
      bounced: result.bounced,
      invalidAddresses: result.invalidAddresses,
      rejected,
      leftOut: result.leftOut,
    },
  });

  return NextResponse.json({
    success: true,
    ...result,
    rejected,
    // Kept for older clients.
    imported: result.created + result.updated,
    failed: rejected,
  });
}

export const POST = route('audience:write', handlePOST);
