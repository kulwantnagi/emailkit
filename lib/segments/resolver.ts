import { Prisma } from '@prisma/client';

export interface FilterCriterion {
  id?: string;
  type: 'tag' | 'date' | 'status' | 'country' | 'source' | 'activity';
  operator: 'is' | 'is_not' | 'within_days' | 'before_date' | 'after_date' | 'not_within_days';
  tagIds?: string[];
  tagMode?: 'ANY' | 'ALL';
  value?: string | number;
  /** Country codes or source names, for 'country' and 'source'. */
  values?: string[];
}

export interface FilterGroup {
  id?: string;
  mode: 'any' | 'all' | 'none'; // Kit: "Matching any of the following", "Matching all of the following", "Matching none of the following"
  criteria: FilterCriterion[];
}

export interface KitSegmentConfig {
  groups?: FilterGroup[];
  // Flat legacy/simplified fields support
  tagIds?: string[];
  excludedTagIds?: string[];
  tagMatchingMode?: 'ANY' | 'ALL';
  status?: string;
  subscribedWithinDays?: number | string;
}

/**
 * Builds a Prisma ContactWhereInput condition based on Kit's Segment logic.
 */
export function buildSegmentWhereClause(rawConfig: any): Prisma.ContactWhereInput {
  if (!rawConfig || typeof rawConfig !== 'object') {
    return { status: 'SUBSCRIBED' };
  }

  const config = rawConfig as KitSegmentConfig;

  // If modern Kit multi-group format is present
  if (Array.isArray(config.groups) && config.groups.length > 0) {
    const groupClauses: Prisma.ContactWhereInput[] = [];

    for (const group of config.groups) {
      if (!Array.isArray(group.criteria) || group.criteria.length === 0) continue;

      const criterionClauses: Prisma.ContactWhereInput[] = [];

      for (const crit of group.criteria) {
        const clause = buildCriterionClause(crit);
        if (clause) criterionClauses.push(clause);
      }

      if (criterionClauses.length === 0) continue;

      if (group.mode === 'all') {
        groupClauses.push({ AND: criterionClauses });
      } else if (group.mode === 'any') {
        groupClauses.push({ OR: criterionClauses });
      } else if (group.mode === 'none') {
        groupClauses.push({
          NOT: {
            OR: criterionClauses,
          },
        });
      }
    }

    if (groupClauses.length > 0) {
      return { AND: groupClauses };
    }
  }

  // Fallback to flat Kit criteria configuration
  const where: Prisma.ContactWhereInput = {};
  const andClauses: Prisma.ContactWhereInput[] = [];

  // 1. Status
  if (config.status && config.status !== 'ALL') {
    andClauses.push({ status: config.status });
  }

  // 2. Included Tags
  if (Array.isArray(config.tagIds) && config.tagIds.length > 0) {
    if (config.tagMatchingMode === 'ALL') {
      for (const tagId of config.tagIds) {
        andClauses.push({
          tags: {
            some: { tagId },
          },
        });
      }
    } else {
      andClauses.push({
        tags: {
          some: {
            tagId: { in: config.tagIds },
          },
        },
      });
    }
  }

  // 3. Excluded Tags (Crucial Kit feature: Exclude subscribers with tags)
  if (Array.isArray(config.excludedTagIds) && config.excludedTagIds.length > 0) {
    andClauses.push({
      tags: {
        none: {
          tagId: { in: config.excludedTagIds },
        },
      },
    });
  }

  // 4. Subscribed within days
  if (config.subscribedWithinDays && !isNaN(Number(config.subscribedWithinDays))) {
    const dateLimit = new Date();
    dateLimit.setDate(dateLimit.getDate() - Number(config.subscribedWithinDays));
    andClauses.push({ createdAt: { gte: dateLimit } });
  }

  if (andClauses.length > 0) {
    where.AND = andClauses;
  }

  return where;
}

function buildCriterionClause(crit: FilterCriterion): Prisma.ContactWhereInput | null {
  if (crit.type === 'country' || crit.type === 'source') {
    const field = crit.type;
    const values = (Array.isArray(crit.values) ? crit.values : []).map((v) => String(v).trim()).filter(Boolean);
    if (values.length === 0) return null;
    if (crit.operator === 'is_not') {
      // Contacts with no country/source recorded are "not" any of these too.
      return { OR: [{ [field]: null }, { [field]: { notIn: values } }] };
    }
    return { [field]: { in: values } };
  }

  if (crit.type === 'activity') {
    const days = Number(crit.value);
    if (!days || isNaN(days) || days <= 0) return null;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    if (crit.operator === 'not_within_days') {
      return { OR: [{ lastEngagedAt: null }, { lastEngagedAt: { lt: since } }] };
    }
    return { lastEngagedAt: { gte: since } };
  }

  if (crit.type === 'tag') {
    const tagIds = Array.isArray(crit.tagIds) ? crit.tagIds.filter(Boolean) : [];
    if (tagIds.length === 0) return null;

    if (crit.operator === 'is') {
      if (crit.tagMode === 'ALL') {
        return {
          AND: tagIds.map((tagId) => ({
            tags: { some: { tagId } },
          })),
        };
      }
      return {
        tags: {
          some: { tagId: { in: tagIds } },
        },
      };
    } else if (crit.operator === 'is_not') {
      return {
        tags: {
          none: { tagId: { in: tagIds } },
        },
      };
    }
  }

  if (crit.type === 'status') {
    const status = String(crit.value || 'SUBSCRIBED');
    if (status === 'ALL') return null;

    if (crit.operator === 'is') {
      return { status };
    } else if (crit.operator === 'is_not') {
      return { status: { not: status } };
    }
  }

  if (crit.type === 'date') {
    if (crit.operator === 'within_days' && crit.value && !isNaN(Number(crit.value))) {
      const dateLimit = new Date();
      dateLimit.setDate(dateLimit.getDate() - Number(crit.value));
      return { createdAt: { gte: dateLimit } };
    }

    if (crit.operator === 'before_date' && crit.value) {
      const d = new Date(String(crit.value));
      if (!isNaN(d.getTime())) {
        return { createdAt: { lte: d } };
      }
    }

    if (crit.operator === 'after_date' && crit.value) {
      const d = new Date(String(crit.value));
      if (!isNaN(d.getTime())) {
        return { createdAt: { gte: d } };
      }
    }
  }

  return null;
}
