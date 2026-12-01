import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { buildSegmentWhereClause } from '@/lib/segments/resolver';

/**
 * Audience module: who a campaign goes to. The recipient count shown while composing
 * and the actual send both resolve through `audienceWhere`, so they can't disagree.
 * Only SUBSCRIBED contacts are ever part of an audience.
 */

export interface AudienceDefinition {
  audienceType?: 'ALL' | 'TAGS' | 'SEGMENT' | 'CUSTOM_FILTER' | string;
  /** Tag names (what the campaign composer stores in Broadcast.targetTags). */
  targetTags?: string[];
  segmentId?: string | null;
  filterConfig?: Record<string, any> | null;
}

export class AudienceError extends Error {}

/**
 * Who may be emailed at all: subscribed, and not an address a validator found to be
 * undeliverable (mailing those hurts the sender's reputation for everyone else).
 */
export const SENDABLE_CONTACT: Prisma.ContactWhereInput = {
  status: 'SUBSCRIBED',
  emailValidation: { not: 'INVALID' },
};

/** Pure part: builds the where-clause once any saved segment has been loaded. */
export function buildAudienceWhere(
  def: AudienceDefinition,
  segmentConfig?: Record<string, any> | null
): Prisma.ContactWhereInput {
  const sendable: Prisma.ContactWhereInput = SENDABLE_CONTACT;
  const type = def.audienceType || 'ALL';

  if (type === 'TAGS') {
    const names = (def.targetTags || []).map((t) => t?.trim()).filter(Boolean) as string[];
    if (names.length === 0) throw new AudienceError('Choose at least one tag for this audience.');
    return { AND: [sendable, { tags: { some: { tag: { name: { in: names } } } } }] };
  }

  if (type === 'SEGMENT' || type === 'CUSTOM_FILTER') {
    const config = segmentConfig ?? def.filterConfig;
    if (!config) throw new AudienceError('The selected segment could not be found.');
    return { AND: [sendable, buildSegmentWhereClause(config)] };
  }

  return sendable;
}

export async function audienceWhere(def: AudienceDefinition): Promise<Prisma.ContactWhereInput> {
  let segmentConfig: Record<string, any> | null = null;
  if ((def.audienceType === 'SEGMENT' || def.audienceType === 'CUSTOM_FILTER') && def.segmentId) {
    const seg = await db.audienceSegment.findUnique({ where: { id: def.segmentId } });
    if (!seg) throw new AudienceError('The selected segment could not be found.');
    segmentConfig = (seg.filterConfig as Record<string, any>) || {};
  }
  return buildAudienceWhere(def, segmentConfig);
}
