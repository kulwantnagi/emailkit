import { describe, it, expect } from 'vitest';
import { buildAudienceWhere, AudienceError } from './audience';
import { buildSegmentWhereClause } from './resolver';

const SENDABLE = { status: 'SUBSCRIBED', emailValidation: { not: 'INVALID' } };

describe('Audience module', () => {
  it('always limits ALL to subscribed contacts with deliverable addresses', () => {
    expect(buildAudienceWhere({ audienceType: 'ALL' })).toEqual(SENDABLE);
  });

  it('keeps the subscribed filter for tag audiences', () => {
    expect(buildAudienceWhere({ audienceType: 'TAGS', targetTags: ['vip'] })).toEqual({
      AND: [SENDABLE, { tags: { some: { tag: { name: { in: ['vip'] } } } } }],
    });
  });

  it('keeps the subscribed filter for segments, even when the segment allows ALL statuses', () => {
    const where = buildAudienceWhere({ audienceType: 'SEGMENT' }, { status: 'ALL', tagIds: ['t1'] });
    expect(where).toEqual({
      AND: [SENDABLE, { AND: [{ tags: { some: { tagId: { in: ['t1'] } } } }] }],
    });
  });

  it('refuses to fall back to everyone when the tag list or segment is missing', () => {
    expect(() => buildAudienceWhere({ audienceType: 'TAGS', targetTags: [] })).toThrow(AudienceError);
    expect(() => buildAudienceWhere({ audienceType: 'SEGMENT' }, null)).toThrow(AudienceError);
  });
});

describe('profile segment criteria', () => {
  const where = (crit: any) => buildSegmentWhereClause({ groups: [{ mode: 'all', criteria: [crit] }] });

  it('filters by country, counting unknown countries as "none of"', () => {
    expect(where({ type: 'country', operator: 'is', values: ['IN', 'PK'] })).toEqual({ AND: [{ AND: [{ country: { in: ['IN', 'PK'] } }] }] });
    expect(where({ type: 'country', operator: 'is_not', values: ['IN'] })).toEqual({
      AND: [{ AND: [{ OR: [{ country: null }, { country: { notIn: ['IN'] } }] }] }],
    });
  });

  it('ignores an empty country or source list instead of matching nobody', () => {
    expect(where({ type: 'source', operator: 'is', values: [] })).toEqual({});
  });

  it('filters by recent activity', () => {
    const active = where({ type: 'activity', operator: 'within_days', value: 30 }) as any;
    const since: Date = active.AND[0].AND[0].lastEngagedAt.gte;
    expect(Math.round((Date.now() - since.getTime()) / 86400000)).toBe(30);
    const inactive = where({ type: 'activity', operator: 'not_within_days', value: 30 }) as any;
    expect(inactive.AND[0].AND[0].OR[0]).toEqual({ lastEngagedAt: null });
  });
});
