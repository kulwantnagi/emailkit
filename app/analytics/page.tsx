'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { SubscriberNavTabs } from '@/components/subscribers/SubscriberNavTabs';
import { AnalyticsFilterBar } from '@/components/analytics/AnalyticsFilterBar';
import { UnsubscribeReasons } from '@/components/analytics/UnsubscribeReasons';
import {
  TotalSubscribersChart,
  NetGrowthChart,
  SourceBreakdownChart,
  EngagementRateChart,
  TimeSeriesPoint,
  SourceItem,
  EngagementScoreItem,
} from '@/components/analytics/AnalyticsCharts';
import {
  Users,
  TrendingUp,
  MailCheck,
  MousePointerClick,
  ShieldCheck,
  Clock,
  Sparkles,
  Send,
  Zap,
  FormInput,
  Star,
  ExternalLink,
  ChevronRight,
  AlertCircle,
  Plus,
} from 'lucide-react';

interface AnalyticsData {
  range: string;
  grouping: 'daily' | 'weekly' | 'monthly';
  kpi: {
    totalSubscribers: number;
    newInRange: number;
    unsubsInRange: number;
    netGrowth: number;
    openRate: number;
    clickRate: number;
    deliverability: number;
    avgListAge: number;
    unsubscribedCount: number;
    unsubscribedRate: number;
  };
  timeSeries: TimeSeriesPoint[];
  sources: SourceItem[];
  engagementScores: EngagementScoreItem[];
  campaignsPerformance: {
    id: string;
    title: string;
    subject: string;
    status: string;
    sentAt: string;
    recipientsCount: number;
    deliveredCount: number;
    openedCount: number;
    clickedCount: number;
    openRate: number;
    clickRate: number;
  }[];
  sequencesPerformance: {
    id: string;
    name: string;
    status: string;
    subscribersCount: number;
    activeCount: number;
    completedCount: number;
    completionRate: number;
    openRate: number;
    clickRate: number;
    emailStepsCount: number;
  }[];
  formsPerformance: {
    id: string;
    name: string;
    type: string;
    viewsCount: number;
    submissionsCount: number;
    conversionRate: number;
    createdAt: string;
  }[];
  tags: { id: string; name: string; color: string; count: number }[];
  segments: { id: string; name: string }[];
}

export default function AnalyticsPage() {
  const [range, setRange] = useState('30d');
  const [grouping, setGrouping] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [selectedTagId, setSelectedTagId] = useState('ALL');
  const [selectedSegmentId, setSelectedSegmentId] = useState('ALL');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        range,
        grouping,
        tagId: selectedTagId,
        segmentId: selectedSegmentId,
      });

      const res = await fetch(`/api/analytics?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load analytics data');
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Failed to parse analytics');
      setData(json);
    } catch (err: unknown) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Error fetching analytics');
    } finally {
      setIsLoading(false);
    }
  }, [range, grouping, selectedTagId, selectedSegmentId]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  // Handle Export CSV
  const handleExportCSV = () => {
    if (!data || !data.timeSeries || data.timeSeries.length === 0) return;
    const headers = ['Date', 'Label', 'Total Subscribers', 'New Subscribers', 'Unsubscribed', 'Net Gain'];
    const rows = data.timeSeries.map((t) => [
      t.date,
      `"${t.label}"`,
      t.totalSubscribers,
      t.newSubscribers,
      t.unsubscribed,
      t.netGain,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `subscribers_analytics_${range}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const kpi = data?.kpi || {
    totalSubscribers: 0,
    newInRange: 0,
    unsubsInRange: 0,
    netGrowth: 0,
    openRate: 0,
    clickRate: 0,
    deliverability: 100,
    avgListAge: 0,
    unsubscribedCount: 0,
    unsubscribedRate: 0,
  };

  return (
    <div className="min-h-screen bg-slate-50/70 pb-20">
      <Header
        title="Subscribers"
        subtitle="Audience growth, engagement intelligence, and conversion analytics"
      />

      <main className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Top Header & Kit-Style Navigation Tabs */}
        <SubscriberNavTabs totalSubscribers={kpi.totalSubscribers} />

        {/* Filter Toolbar (Date range, Filters by Tag/Segment, Grouping, CSV Export, Refresh) */}
        <AnalyticsFilterBar
          range={range}
          setRange={setRange}
          grouping={grouping}
          setGrouping={setGrouping}
          selectedTagId={selectedTagId}
          setSelectedTagId={setSelectedTagId}
          selectedSegmentId={selectedSegmentId}
          setSelectedSegmentId={setSelectedSegmentId}
          tags={data?.tags || []}
          segments={data?.segments || []}
          isLoading={isLoading}
          onRefresh={fetchAnalytics}
          onExportCSV={handleExportCSV}
        />

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* 5 KPI Summary Cards (Identical to Kit) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {/* Confirmed Subscribers */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs hover:shadow-xs transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Confirmed subscribers
              </span>
              <span className="w-7 h-7 rounded-lg bg-[#8BE600]/20 flex items-center justify-center text-[#1B3600]">
                <Users className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">
                {kpi.totalSubscribers.toLocaleString()}
              </span>
              {kpi.newInRange > 0 && (
                <span className="text-xs font-bold text-[#1B3600] bg-[#8BE600]/25 px-1.5 py-0.5 rounded-md">
                  +{kpi.newInRange}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-1 font-medium flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#8BE600]" />
              {kpi.netGrowth >= 0 ? `+${kpi.netGrowth}` : kpi.netGrowth} net this period
            </p>
          </div>

          {/* Open Rate */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs hover:shadow-xs transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Open rate
              </span>
              <span className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
                <MailCheck className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">
                {kpi.openRate.toFixed(2)}%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1 font-medium">
              Across broadcast campaigns
            </p>
          </div>

          {/* Click Rate */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs hover:shadow-xs transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Click rate
              </span>
              <span className="w-7 h-7 rounded-lg bg-violet-50 flex items-center justify-center text-violet-600">
                <MousePointerClick className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">
                {kpi.clickRate.toFixed(2)}%
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1 font-medium">
              Tracked link clicks
            </p>
          </div>

          {/* Deliverability */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs hover:shadow-xs transition-all">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Deliverability
              </span>
              <span className="w-7 h-7 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
                <ShieldCheck className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">
                {kpi.deliverability.toFixed(2)}%
              </span>
            </div>
            <p className="text-[11px] text-emerald-600 mt-1 font-medium flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              High inbox placement
            </p>
          </div>

          {/* Avg List Age */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-2xs hover:shadow-xs transition-all col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Avg list age
              </span>
              <span className="w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600">
                <Clock className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-black text-slate-900">
                {kpi.avgListAge} yrs
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1 font-medium">
              Average subscriber tenure
            </p>
          </div>
        </div>

        {/* Main Chart 1: Total Confirmed Subscribers Over Time */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-900">Total subscribers</h2>
                <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-[#8BE600]/20 text-[#1B3600]">
                  Live
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Confirmed subscribers over time ({grouping} aggregation)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#8BE600]" />
              <span className="text-xs font-bold text-slate-700">Confirmed subscribers</span>
            </div>
          </div>

          <div className="pt-2">
            <TotalSubscribersChart data={data?.timeSeries || []} />
          </div>
        </div>

        {/* Main Chart 2: Net Subscriber Growth (New vs Cancellations vs Net Line) */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900">Net subscriber growth</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                New subscribers vs cancellations / unsubscribes over time
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6]" />
                <span className="font-semibold text-slate-700">New subscribers</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span className="font-semibold text-slate-700">Cancellations</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-slate-900 border-t border-dashed border-slate-900" />
                <span className="font-semibold text-slate-900">Net gain</span>
              </div>
            </div>
          </div>

          <div className="pt-2">
            <NetGrowthChart data={data?.timeSeries || []} />
          </div>
        </div>

        {/* Row 3: 2 Side-by-Side Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: New Subscribers by Source */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-black text-slate-900">New subscribers by source</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Acquisition channels contributing to subscriber growth
              </p>
            </div>
            <SourceBreakdownChart sources={data?.sources || []} />
          </div>

          {/* Right: Broadcast & Email Engagement Rates */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
            <div>
              <h3 className="text-base font-black text-slate-900">Campaign engagement trends</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Historical open rate % vs click rate % across broadcasts
              </p>
            </div>
            <EngagementRateChart
              campaigns={
                data?.campaignsPerformance?.map((c) => ({
                  title: c.title,
                  openRate: c.openRate,
                  clickRate: c.clickRate,
                  sentAt: c.sentAt,
                })) || []
              }
            />
          </div>
        </div>

        {/* Drilldown Section 1: Broadcasts Performance Trend */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-slate-900">Broadcast performance trend</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare performance trends across recent email campaigns
              </p>
            </div>
            <Link
              href="/campaigns"
              className="text-xs font-bold text-slate-700 hover:text-slate-950 flex items-center gap-1 group"
            >
              <span>View all campaigns</span>
              <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </Link>
          </div>

          {data?.campaignsPerformance && data.campaignsPerformance.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-3">Campaign</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Recipients</th>
                    <th className="py-3 px-3">Open Rate</th>
                    <th className="py-3 px-3">Click Rate</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {data.campaignsPerformance.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-3 font-bold text-slate-900 max-w-xs truncate">
                        {c.title}
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-600 font-semibold">
                        {c.recipientsCount.toLocaleString()}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-800">{c.openRate}%</span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-800">{c.clickRate}%</span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <Link
                          href={`/campaigns/${c.id}`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-950"
                        >
                          Details <ExternalLink className="w-3 h-3" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
              <Send className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-700">No campaigns broadcasted yet</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Broadcast campaigns to see open rates, click tracking, and unsubscribes in this table.
              </p>
              <Link
                href="/campaigns/create"
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Campaign</span>
              </Link>
            </div>
          )}
        </div>

        {/* Drilldown Section 2: Automations & Sequences Performance */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-slate-900">Sequence & automation performance</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Track subscriber flow and completion rates through drip sequences
              </p>
            </div>
            <Link
              href="/sequences"
              className="text-xs font-bold text-slate-700 hover:text-slate-950 flex items-center gap-1 group"
            >
              <span>View all sequences</span>
              <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </Link>
          </div>

          {data?.sequencesPerformance && data.sequencesPerformance.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.sequencesPerformance.map((seq) => (
                <div
                  key={seq.id}
                  className="p-4 rounded-xl border border-slate-200/80 bg-white hover:border-slate-300 hover:shadow-xs transition-all space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-xs text-slate-900 truncate">{seq.name}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {seq.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 py-2 border-y border-slate-100 text-center">
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Enrolled</p>
                      <p className="text-xs font-black text-slate-900 mt-0.5">{seq.subscribersCount}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Active</p>
                      <p className="text-xs font-black text-blue-600 mt-0.5">{seq.activeCount}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Completed</p>
                      <p className="text-xs font-black text-emerald-600 mt-0.5">{seq.completedCount}</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{seq.emailStepsCount} emails in sequence</span>
                    <Link
                      href={`/sequences/${seq.id}`}
                      className="font-bold text-slate-900 hover:underline flex items-center gap-1"
                    >
                      Manage <ChevronRight className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
              <Zap className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-700">No automated drip sequences created yet</p>
              <Link
                href="/sequences"
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors"
              >
                <span>Create Sequence</span>
              </Link>
            </div>
          )}
        </div>

        {/* Drilldown Section 3: Forms & Landing Pages Conversion */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-slate-900">Form & landing page conversion</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Conversion performance across opt-in forms and embeddable widgets
              </p>
            </div>
            <Link
              href="/forms"
              className="text-xs font-bold text-slate-700 hover:text-slate-950 flex items-center gap-1 group"
            >
              <span>View all forms</span>
              <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </Link>
          </div>

          {data?.formsPerformance && data.formsPerformance.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-3">Form Name</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Visitors / Views</th>
                    <th className="py-3 px-3">Subscribers</th>
                    <th className="py-3 px-3">Conversion Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {data.formsPerformance.map((f) => (
                    <tr key={f.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-3 font-bold text-slate-900">{f.name}</td>
                      <td className="py-3 px-3">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          {f.type}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-700">{f.viewsCount.toLocaleString()}</td>
                      <td className="py-3 px-3 font-semibold text-slate-700">{f.submissionsCount.toLocaleString()}</td>
                      <td className="py-3 px-3">
                        <span className="font-extrabold text-[#1B3600] bg-[#8BE600]/25 px-2 py-0.5 rounded-md">
                          {f.conversionRate}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
              <FormInput className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-700">No opt-in forms created yet</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Create inline forms or popups to capture leads and monitor conversion rates here.
              </p>
              <Link
                href="/forms"
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Form</span>
              </Link>
            </div>
          )}
        </div>

        {/* Drilldown Section 4: Subscriber Engagement Scoring (1 to 5 Stars) */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs space-y-4">
          <div>
            <h3 className="text-base font-black text-slate-900">Subscriber engagement scoring</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Kit-standard 5-star algorithmic engagement segmentation across your entire list
            </p>
          </div>

          <div className="space-y-3">
            {data?.engagementScores?.map((score) => (
              <div
                key={score.stars}
                className="p-3.5 rounded-xl border border-slate-100 bg-white hover:border-slate-200 transition-all flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-0.5 shrink-0">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= score.stars ? 'text-amber-400 fill-amber-400' : 'text-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  <div>
                    <span className="font-extrabold text-xs text-slate-900">{score.label}</span>
                    <p className="text-[11px] text-slate-400">{score.description}</p>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0 sm:text-right">
                  <div className="w-32 bg-slate-100 h-2 rounded-full overflow-hidden hidden sm:block">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${score.percentage}%`,
                        backgroundColor: score.color,
                      }}
                    />
                  </div>
                  <div className="min-w-[70px]">
                    <span className="font-extrabold text-xs text-slate-900">{score.count}</span>
                    <span className="text-[11px] text-slate-400 font-medium ml-1">
                      ({score.percentage}%)
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <UnsubscribeReasons />
      </main>
    </div>
  );
}
