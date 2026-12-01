import React from 'react';
import Link from 'next/link';
import { APP_NAME } from '@/lib/config/app';
import { db } from '@/lib/db';
import { Header } from '@/components/Header';
import { formatDate, formatNumber } from '@/lib/utils';
import {
  Users,
  Send,
  Zap,
  MailCheck,
  TrendingUp,
  ArrowUpRight,
  Sparkles,
} from 'lucide-react';

export const revalidate = 0;

export default async function DashboardPage() {
  let contactsCount = 0;
  let activeWorkflowsCount = 0;
  let broadcasts: any[] = [];
  let recentRuns: any[] = [];

  try {
    const [cCount, wCount, bCasts, rRuns] = await Promise.all([
      db.contact.count({ where: { status: 'SUBSCRIBED' } }).catch(() => 0),
      db.workflow.count({ where: { status: 'ACTIVE' } }).catch(() => 0),
      db.broadcast.findMany({
        take: 6,
        orderBy: { createdAt: 'desc' },
        include: { segment: true },
      }).catch(() => []),
      db.workflowRun.findMany({
        take: 6,
        orderBy: { startedAt: 'desc' },
        include: { workflow: true, contact: true },
      }).catch(() => []),
    ]);

    contactsCount = cCount;
    activeWorkflowsCount = wCount;
    broadcasts = bCasts;
    recentRuns = rRuns;
  } catch (err) {
    console.error('Failed to load dashboard metrics from database:', err);
  }

  const totalBroadcasts = broadcasts.length;
  const totalEmailsSent = broadcasts.reduce((acc, b) => acc + (b?.recipientsCount || 0), 0);
  const totalDelivered = broadcasts.reduce((acc, b) => acc + (b?.deliveredCount || 0), 0);
  const totalOpened = broadcasts.reduce((acc, b) => acc + (b?.openedCount || 0), 0);
  const avgOpenRate = totalDelivered > 0 ? ((totalOpened / totalDelivered) * 100).toFixed(1) : '0.0';
  const deliveryRate = totalEmailsSent > 0 ? ((totalDelivered / totalEmailsSent) * 100).toFixed(1) : '100.0';

  return (
    <>
      <Header title="Overview" subtitle="Email marketing, campaigns, and live automation metrics" />

      <div className="p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8 max-w-7xl mx-auto w-full">
        {/* Signature Light Hero Banner */}
        <div className="rounded-3xl bg-white border border-[#E5E5DF] p-5 sm:p-8 text-slate-900 shadow-xs relative overflow-hidden">
          {/* Subtle Lime Ambient Signal */}
          <div className="absolute -right-16 -top-16 w-96 h-96 bg-[#8BE600]/10 rounded-full blur-3xl pointer-events-none"></div>

          <div className="relative z-10 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#8BE600]/15 px-3 py-1 text-xs font-bold text-[#1f4200] mb-3.5 border border-[#8BE600]/30">
              <span className="w-2 h-2 rounded-full bg-[#8BE600] animate-pulse" />
              <span>Email Platform Active</span>
            </div>

            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 mb-2">
              {APP_NAME} Email Marketing
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-6 font-normal">
              Broadcast high-converting email campaigns, build event-driven automations, and organize your audience with Kit-style tags and dynamic segments.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/campaigns/create"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-xs transition-all active:scale-95"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Create Campaign</span>
              </Link>
              <Link
                href="/automations"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition-all"
              >
                <Zap className="w-3.5 h-3.5 text-[#0B0B0B]" />
                <span>Explore Automations</span>
              </Link>
              <Link
                href="/contacts"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition-all"
              >
                <Users className="w-3.5 h-3.5 text-slate-600" />
                <span>Subscribers & Tags</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 4 Clickable Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <Link
            href="/contacts"
            className="group bg-white rounded-2xl p-6 border border-[#E5E5DF] hover:border-slate-300 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between cursor-pointer"
            title="View Subscribers & Tags"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-[#73736C] group-hover:text-slate-900 transition-colors uppercase tracking-wider">
                  Subscribers
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#8BE600]/15 text-[#111111] flex items-center justify-center font-bold group-hover:bg-[#8BE600]/25 transition-colors">
                <Users className="w-5 h-5 text-[#111111]" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-[#111111]">{formatNumber(contactsCount)}</p>
              <p className="text-xs text-[#73736C] mt-1 flex items-center gap-1.5 font-medium">
                <span className="w-2 h-2 rounded-full bg-[#8BE600]" /> Active confirmed
              </p>
            </div>
          </Link>

          <Link
            href="/automations"
            className="group bg-white rounded-2xl p-6 border border-[#E5E5DF] hover:border-slate-300 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between cursor-pointer"
            title="Explore Automations & Workflows"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-[#73736C] group-hover:text-slate-900 transition-colors uppercase tracking-wider">
                  Automations
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center group-hover:bg-amber-100 transition-colors">
                <Zap className="w-5 h-5" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-[#111111]">{formatNumber(activeWorkflowsCount)}</p>
              <p className="text-xs text-[#73736C] mt-1 flex items-center gap-1.5 font-medium">
                <span className="text-amber-600 font-semibold">Active workflows</span> running
              </p>
            </div>
          </Link>

          <Link
            href="/campaigns"
            className="group bg-white rounded-2xl p-6 border border-[#E5E5DF] hover:border-slate-300 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between cursor-pointer"
            title="View Email Campaigns"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-[#73736C] group-hover:text-slate-900 transition-colors uppercase tracking-wider">
                  Emails Delivered
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#8BE600]/15 text-[#111111] flex items-center justify-center group-hover:bg-[#8BE600]/25 transition-colors">
                <MailCheck className="w-5 h-5 text-[#111111]" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-[#111111]">{formatNumber(totalDelivered)}</p>
              <p className="text-xs text-[#73736C] mt-1 flex items-center gap-1 font-medium">
                <span className="text-[#111111] font-bold">{deliveryRate}%</span> delivery success
              </p>
            </div>
          </Link>

          <Link
            href="/analytics"
            className="group bg-white rounded-2xl p-6 border border-[#E5E5DF] hover:border-slate-300 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between cursor-pointer"
            title="View Full Email Analytics"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-[#73736C] group-hover:text-slate-900 transition-colors uppercase tracking-wider">
                  Avg Open Rate
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all" />
              </div>
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center group-hover:bg-purple-100 transition-colors">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>
            <div>
              <p className="text-3xl font-extrabold text-[#111111]">{avgOpenRate}%</p>
              <p className="text-xs text-[#73736C] mt-1 flex items-center gap-1 font-medium">
                Across {totalBroadcasts} broadcast campaigns
              </p>
            </div>
          </Link>
        </div>

        {/* 2 Column Layout: Recent Campaigns & Automation Runs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Recent Campaigns */}
          <div className="bg-white rounded-2xl border border-[#E5E5DF] shadow-xs overflow-hidden flex flex-col">
            <div className="p-6 border-b border-[#F0F0EA] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#111111]">Recent Campaigns</h3>
                <p className="text-xs text-[#73736C]">Latest email marketing broadcasts</p>
              </div>
              <Link
                href="/campaigns"
                className="text-xs font-bold text-[#111111] hover:text-[#8BE600] flex items-center gap-1 transition-colors"
              >
                <span>View all</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="divide-y divide-[#F0F0EA] flex-1">
              {broadcasts.length === 0 ? (
                <div className="p-10 text-center">
                  <Send className="w-10 h-10 text-[#C7C7BE] mx-auto mb-3" />
                  <p className="text-sm font-semibold text-[#111111]">No campaigns yet</p>
                  <p className="text-xs text-[#73736C] mt-1">Send your first email broadcast to engage subscribers.</p>
                  <Link
                    href="/campaigns/create"
                    className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-colors"
                  >
                    Create Campaign
                  </Link>
                </div>
              ) : (
                broadcasts.map((b) => (
                  <div key={b.id} className="p-4 hover:bg-[#F7F7F2] transition-colors flex items-center justify-between">
                    <div className="min-w-0 pr-4">
                      <p className="text-xs font-bold text-[#111111] truncate">{b.title || b.subject}</p>
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-[#73736C]">
                        <span>{formatDate(b.sentAt || b.createdAt)}</span>
                        <span>•</span>
                        <span>{b.recipientsCount} recipients</span>
                      </div>
                    </div>
                    <div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          b.status === 'SENT'
                            ? 'bg-[#8BE600]/15 text-[#111111] border border-[#8BE600]/30'
                            : b.status === 'SENDING'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Recent Automation Runs */}
          <div className="bg-white rounded-2xl border border-[#E5E5DF] shadow-xs overflow-hidden flex flex-col">
            <div className="p-6 border-b border-[#F0F0EA] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-[#111111]">Recent Automation Runs</h3>
                <p className="text-xs text-[#73736C]">Live events & subscriber flows</p>
              </div>
              <Link
                href="/automations"
                className="text-xs font-bold text-[#111111] hover:text-[#8BE600] flex items-center gap-1 transition-colors"
              >
                <span>View all</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="divide-y divide-[#F0F0EA] flex-1">
              {recentRuns.length === 0 ? (
                <div className="p-10 text-center">
                  <Zap className="w-10 h-10 text-[#C7C7BE] mx-auto mb-3" />
                  <p className="text-sm font-semibold text-[#111111]">No automation executions yet</p>
                  <p className="text-xs text-[#73736C] mt-1">Triggers like SUBSCRIBER_CREATED will automatically execute workflows.</p>
                </div>
              ) : (
                recentRuns.map((r) => (
                  <div key={r.id} className="p-4 hover:bg-[#F7F7F2] transition-colors flex items-center justify-between">
                    <div className="min-w-0 pr-4">
                      <p className="text-xs font-bold text-[#111111] truncate">{r.workflow?.name || 'Automation Workflow'}</p>
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-[#73736C]">
                        <span>{r.contact?.email || 'Webhook trigger'}</span>
                        <span>•</span>
                        <span>Step {r.currentStepNumber}</span>
                      </div>
                    </div>
                    <div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.status === 'COMPLETED'
                            ? 'bg-[#8BE600]/15 text-[#111111] border border-[#8BE600]/30'
                            : r.status === 'RUNNING'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
