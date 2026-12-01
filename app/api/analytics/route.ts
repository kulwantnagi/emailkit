import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { buildSegmentWhereClause } from '@/lib/segments/resolver';
import { Prisma } from '@prisma/client';
import { route } from '@/lib/http/route';

export const dynamic = 'force-dynamic';

interface TimeSeriesPoint {
  date: string;
  label: string;
  totalSubscribers: number;
  newSubscribers: number;
  unsubscribed: number;
  netGain: number;
}

async function handleGET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const range = searchParams.get('range') || '30d'; // 7d, 30d, 90d, 12m, all
    const groupingParam = searchParams.get('grouping'); // daily, weekly, monthly
    const tagId = searchParams.get('tagId');
    const segmentId = searchParams.get('segmentId');

    const now = new Date();
    let startDate: Date;
    let autoGrouping: 'daily' | 'weekly' | 'monthly' = 'daily';

    switch (range) {
      case '7d':
        startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        autoGrouping = 'daily';
        break;
      case '90d':
        startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
        autoGrouping = 'weekly';
        break;
      case '12m':
        startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
        autoGrouping = 'monthly';
        break;
      case 'all':
        startDate = new Date(2024, 0, 1);
        autoGrouping = 'monthly';
        break;
      case '30d':
      default:
        startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        autoGrouping = 'daily';
        break;
    }

    const grouping = groupingParam === 'daily' || groupingParam === 'weekly' || groupingParam === 'monthly'
      ? groupingParam
      : autoGrouping;

    // Build base contact filter for tag / segment
    let baseWhere: Prisma.ContactWhereInput = {};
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

    if (tagId && tagId !== 'ALL') {
      andConditions.push({
        tags: {
          some: { tagId },
        },
      });
    }

    const contactWhere: Prisma.ContactWhereInput = andConditions.length > 0
      ? { AND: andConditions }
      : {};

    // 1. Fetch all matching contacts with relevant timeline & engagement info
    const [
      contacts,
      allTags,
      allSegments,
      broadcasts,
      sequences,
      forms,
      totalBroadcastRecipients,
    ] = await Promise.all([
      db.contact.findMany({
        where: contactWhere,
        select: {
          id: true,
          email: true,
          status: true,
          engagementScore: true,
          lastEngagedAt: true,
          createdAt: true,
          updatedAt: true,
          source: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      db.tag.findMany({
        select: {
          id: true,
          name: true,
          color: true,
          _count: { select: { contacts: true } },
        },
        orderBy: { name: 'asc' },
      }),
      db.audienceSegment.findMany({
        select: {
          id: true,
          name: true,
          filterConfig: true,
        },
        orderBy: { name: 'asc' },
      }),
      db.broadcast.findMany({
        select: {
          id: true,
          title: true,
          subject: true,
          status: true,
          sentAt: true,
          createdAt: true,
          recipientsCount: true,
          deliveredCount: true,
          openedCount: true,
          clickedCount: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      db.sequence.findMany({
        select: {
          id: true,
          name: true,
          status: true,
          subscribers: {
            select: { id: true, status: true },
          },
          emails: {
            select: { sentCount: true, openedCount: true, clickedCount: true },
          },
        },
        take: 10,
      }),
      db.form.findMany({
        select: {
          id: true,
          name: true,
          type: true,
          viewsCount: true,
          submissionsCount: true,
          createdAt: true,
        },
        orderBy: { viewsCount: 'desc' },
        take: 10,
      }),
      db.broadcastRecipient.groupBy({
        by: ['status'],
        _count: { id: true },
      }),
    ]);

    // 2. Summary KPI Calculations
    const confirmedContacts = contacts.filter((c) => c.status === 'SUBSCRIBED');
    const unsubscribedContacts = contacts.filter((c) => c.status === 'UNSUBSCRIBED');
    const totalSubscribers = confirmedContacts.length;
    const totalUnsubscribed = unsubscribedContacts.length;

    // Contacts added in the selected time range
    const newInRange = contacts.filter(
      (c) => c.createdAt >= startDate && c.createdAt <= now && c.status === 'SUBSCRIBED'
    ).length;

    const unsubsInRange = contacts.filter(
      (c) => c.status === 'UNSUBSCRIBED' && c.updatedAt >= startDate && c.updatedAt <= now
    ).length;

    const netGrowth = newInRange - unsubsInRange;

    // Rates across broadcasts
    let totalDelivered = 0;
    let totalOpened = 0;
    let totalClicked = 0;
    let totalFailed = 0;

    for (const b of broadcasts) {
      totalDelivered += b.deliveredCount || 0;
      totalOpened += b.openedCount || 0;
      totalClicked += b.clickedCount || 0;
    }

    for (const group of totalBroadcastRecipients) {
      if (group.status === 'FAILED') totalFailed += group._count.id;
    }

    const openRate = totalDelivered > 0 ? (totalOpened / totalDelivered) * 100 : 0;
    const clickRate = totalDelivered > 0 ? (totalClicked / totalDelivered) * 100 : 0;
    const totalDeliveryAttempts = totalDelivered + totalFailed;
    const deliverability = totalDeliveryAttempts > 0
      ? (totalDelivered / totalDeliveryAttempts) * 100
      : 100.0;

    // Unsubscribe rate
    const totalHistorical = totalSubscribers + totalUnsubscribed;
    const unsubscribeRate = totalHistorical > 0 ? (totalUnsubscribed / totalHistorical) * 100 : 0;

    // Average List Age in years
    let avgListAgeYears = 0;
    if (confirmedContacts.length > 0) {
      const totalAgeMs = confirmedContacts.reduce(
        (acc, c) => acc + (now.getTime() - new Date(c.createdAt).getTime()),
        0
      );
      const avgAgeDays = totalAgeMs / confirmedContacts.length / (1000 * 60 * 60 * 24);
      avgListAgeYears = parseFloat((avgAgeDays / 365.25).toFixed(1));
    }

    // 3. Time Series Bucket Generation
    const timeSeriesMap = new Map<string, { label: string; newSubs: number; unsubs: number }>();
    const bucketDates: { key: string; label: string; dateObj: Date }[] = [];

    const cursor = new Date(startDate);
    cursor.setHours(0, 0, 0, 0);

    while (cursor <= now) {
      let key = '';
      let label = '';

      if (grouping === 'daily') {
        key = cursor.toISOString().slice(0, 10); // YYYY-MM-DD
        label = cursor.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        bucketDates.push({ key, label, dateObj: new Date(cursor) });
        timeSeriesMap.set(key, { label, newSubs: 0, unsubs: 0 });
        cursor.setDate(cursor.getDate() + 1);
      } else if (grouping === 'weekly') {
        key = cursor.toISOString().slice(0, 10);
        label = `Week of ${cursor.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
        bucketDates.push({ key, label, dateObj: new Date(cursor) });
        timeSeriesMap.set(key, { label, newSubs: 0, unsubs: 0 });
        cursor.setDate(cursor.getDate() + 7);
      } else {
        // monthly
        key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
        label = cursor.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        bucketDates.push({ key, label, dateObj: new Date(cursor) });
        timeSeriesMap.set(key, { label, newSubs: 0, unsubs: 0 });
        cursor.setMonth(cursor.getMonth() + 1);
      }
    }

    // Tally contacts into buckets
    for (const c of contacts) {
      const cDate = new Date(c.createdAt);
      if (cDate < startDate || cDate > now) continue;

      let key = '';
      if (grouping === 'daily') {
        key = cDate.toISOString().slice(0, 10);
      } else if (grouping === 'weekly') {
        const bucket = bucketDates.find(
          (b, idx) => {
            const nextB = bucketDates[idx + 1];
            return cDate >= b.dateObj && (!nextB || cDate < nextB.dateObj);
          }
        );
        key = bucket ? bucket.key : bucketDates[0]?.key;
      } else {
        key = `${cDate.getFullYear()}-${String(cDate.getMonth() + 1).padStart(2, '0')}`;
      }

      if (key && timeSeriesMap.has(key)) {
        const item = timeSeriesMap.get(key)!;
        if (c.status === 'SUBSCRIBED') {
          item.newSubs += 1;
        }
      }

      if (c.status === 'UNSUBSCRIBED' && c.updatedAt >= startDate && c.updatedAt <= now) {
        const uDate = new Date(c.updatedAt);
        let uKey = '';
        if (grouping === 'daily') {
          uKey = uDate.toISOString().slice(0, 10);
        } else if (grouping === 'weekly') {
          const bucket = bucketDates.find(
            (b, idx) => {
              const nextB = bucketDates[idx + 1];
              return uDate >= b.dateObj && (!nextB || uDate < nextB.dateObj);
            }
          );
          uKey = bucket ? bucket.key : bucketDates[0]?.key;
        } else {
          uKey = `${uDate.getFullYear()}-${String(uDate.getMonth() + 1).padStart(2, '0')}`;
        }
        if (uKey && timeSeriesMap.has(uKey)) {
          timeSeriesMap.get(uKey)!.unsubs += 1;
        }
      }
    }

    // Cumulative running total
    const priorCount = contacts.filter(
      (c) => c.createdAt < startDate && c.status === 'SUBSCRIBED'
    ).length;

    let runningTotal = priorCount;
    const timeSeries: TimeSeriesPoint[] = [];

    for (const b of bucketDates) {
      const data = timeSeriesMap.get(b.key) || { label: b.label, newSubs: 0, unsubs: 0 };
      const netGain = data.newSubs - data.unsubs;
      runningTotal = Math.max(0, runningTotal + netGain);

      timeSeries.push({
        date: b.key,
        label: data.label,
        totalSubscribers: runningTotal,
        newSubscribers: data.newSubs,
        unsubscribed: data.unsubs,
        netGain,
      });
    }

    // 4. Source Breakdown: where contacts came from, from each contact's recorded source.
    const SOURCE_COLORS = ['#8BE600', '#3B82F6', '#8B5CF6', '#F59E0B', '#06B6D4', '#EC4899'];
    const bySource = new Map<string, number>();
    for (const c of contacts) {
      const name = c.source?.trim() || 'Unknown';
      bySource.set(name, (bySource.get(name) || 0) + 1);
    }
    const ranked = [...bySource.entries()].sort((a, b) => b[1] - a[1]);
    const top = ranked.slice(0, 5);
    const rest = ranked.slice(5).reduce((sum, [, n]) => sum + n, 0);
    if (rest > 0) top.push(['Other', rest]);
    const sources = top.map(([name, count], i) => ({
      name,
      count,
      color: SOURCE_COLORS[i % SOURCE_COLORS.length],
      share: 0,
    }));

    const sumCounts = sources.reduce((acc, s) => acc + s.count, 0) || 1;
    for (const s of sources) {
      s.share = parseFloat(((s.count / sumCounts) * 100).toFixed(1));
    }

    // 5. Engagement Score Distribution
    const starCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const c of confirmedContacts) {
      const score = Math.min(5, Math.max(1, c.engagementScore || 3)) as 1 | 2 | 3 | 4 | 5;
      starCounts[score]++;
    }

    const engagementScores = [
      {
        stars: 5,
        label: 'Champions',
        description: 'Opens and clicks almost every email',
        count: starCounts[5],
        percentage: totalSubscribers > 0 ? parseFloat(((starCounts[5] / totalSubscribers) * 100).toFixed(1)) : 0,
        color: '#8BE600',
      },
      {
        stars: 4,
        label: 'Engaged',
        description: 'Frequent opens and steady engagement',
        count: starCounts[4],
        percentage: totalSubscribers > 0 ? parseFloat(((starCounts[4] / totalSubscribers) * 100).toFixed(1)) : 0,
        color: '#10B981',
      },
      {
        stars: 3,
        label: 'Active',
        description: 'Regular subscribers with moderate activity',
        count: starCounts[3],
        percentage: totalSubscribers > 0 ? parseFloat(((starCounts[3] / totalSubscribers) * 100).toFixed(1)) : 0,
        color: '#3B82F6',
      },
      {
        stars: 2,
        label: 'Cooling Down',
        description: 'Has not engaged in the past 60 days',
        count: starCounts[2],
        percentage: totalSubscribers > 0 ? parseFloat(((starCounts[2] / totalSubscribers) * 100).toFixed(1)) : 0,
        color: '#F59E0B',
      },
      {
        stars: 1,
        label: 'Cold / Inactive',
        description: 'No recent opens or clicks (candidates for pruning)',
        count: starCounts[1],
        percentage: totalSubscribers > 0 ? parseFloat(((starCounts[1] / totalSubscribers) * 100).toFixed(1)) : 0,
        color: '#EF4444',
      },
    ];

    // 6. Broadcasts Performance Breakdown
    const campaignsPerformance = broadcasts.map((b) => {
      const delivered = b.deliveredCount || 0;
      const bOpenRate = delivered > 0 ? ((b.openedCount || 0) / delivered) * 100 : 0;
      const bClickRate = delivered > 0 ? ((b.clickedCount || 0) / delivered) * 100 : 0;
      return {
        id: b.id,
        title: b.title,
        subject: b.subject,
        status: b.status,
        sentAt: b.sentAt || b.createdAt,
        recipientsCount: b.recipientsCount,
        deliveredCount: delivered,
        openedCount: b.openedCount,
        clickedCount: b.clickedCount,
        openRate: parseFloat(bOpenRate.toFixed(1)),
        clickRate: parseFloat(bClickRate.toFixed(1)),
      };
    });

    // 7. Sequences & Automations Performance Breakdown
    const sequencesPerformance = sequences.map((seq) => {
      const totalSent = seq.emails.reduce((acc, e) => acc + (e.sentCount || 0), 0);
      const totalOpened = seq.emails.reduce((acc, e) => acc + (e.openedCount || 0), 0);
      const totalClicked = seq.emails.reduce((acc, e) => acc + (e.clickedCount || 0), 0);
      const activeSubs = seq.subscribers.filter((s) => s.status === 'ACTIVE').length;
      const completedSubs = seq.subscribers.filter((s) => s.status === 'COMPLETED').length;
      const totalSubs = seq.subscribers.length;
      const completionRate = totalSubs > 0 ? (completedSubs / totalSubs) * 100 : 0;

      return {
        id: seq.id,
        name: seq.name,
        status: seq.status,
        subscribersCount: totalSubs,
        activeCount: activeSubs,
        completedCount: completedSubs,
        completionRate: parseFloat(completionRate.toFixed(1)),
        openRate: totalSent > 0 ? parseFloat(((totalOpened / totalSent) * 100).toFixed(1)) : 0,
        clickRate: totalSent > 0 ? parseFloat(((totalClicked / totalSent) * 100).toFixed(1)) : 0,
        emailStepsCount: seq.emails.length,
      };
    });

    // 8. Forms & Landing Pages Conversion
    const formsPerformance = forms.map((f) => {
      const views = f.viewsCount || 0;
      const submissions = f.submissionsCount || 0;
      const conversionRate = views > 0 ? (submissions / views) * 100 : submissions > 0 ? 100 : 0;
      return {
        id: f.id,
        name: f.name,
        type: f.type,
        viewsCount: views,
        submissionsCount: submissions,
        conversionRate: parseFloat(conversionRate.toFixed(1)),
        createdAt: f.createdAt,
      };
    });

    return NextResponse.json({
      success: true,
      range,
      grouping,
      kpi: {
        totalSubscribers,
        newInRange,
        unsubsInRange,
        netGrowth,
        openRate: parseFloat(openRate.toFixed(2)),
        clickRate: parseFloat(clickRate.toFixed(2)),
        deliverability: parseFloat(deliverability.toFixed(2)),
        avgListAge: avgListAgeYears,
        unsubscribedCount: totalUnsubscribed,
        unsubscribedRate: parseFloat(unsubscribeRate.toFixed(2)),
      },
      timeSeries,
      sources,
      engagementScores,
      campaignsPerformance,
      sequencesPerformance,
      formsPerformance,
      tags: allTags.map((t) => ({ id: t.id, name: t.name, color: t.color, count: t._count.contacts })),
      segments: allSegments.map((s) => ({ id: s.id, name: s.name })),
    });
  } catch (error) {
    console.error('Error fetching analytics:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch analytics data' },
      { status: 500 }
    );
  }
}

export const GET = route('read', handleGET);
