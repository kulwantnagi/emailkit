import React from 'react';
import Link from 'next/link';
import { db } from '@/lib/db';
import { CampaignStatusBadge } from '@/components/campaigns/StatusBadge';
import { Header } from '@/components/Header';
import { formatDate, formatNumber } from '@/lib/utils';
import { Send, Plus, Radio, Users, CheckCircle2, Clock, AlertCircle } from 'lucide-react';

export const revalidate = 0;

export default async function CampaignsPage() {
  let broadcasts: any[] = [];
  try {
    broadcasts = await db.broadcast.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        segment: true,
        _count: {
          select: { recipients: true },
        },
      },
    });
  } catch (err) {
    console.error('Failed to load campaigns from database:', err);
  }

  const totalBroadcasts = broadcasts.length;
  const totalSent = broadcasts.reduce((acc, b) => acc + (b?.recipientsCount || 0), 0);
  const totalDelivered = broadcasts.reduce((acc, b) => acc + (b?.deliveredCount || 0), 0);
  const totalOpened = broadcasts.reduce((acc, b) => acc + (b?.openedCount || 0), 0);
  const avgOpenRate = totalDelivered > 0 ? ((totalOpened / totalDelivered) * 100).toFixed(1) : '0.0';

  return (
    <>
      <Header title="Campaigns" subtitle="Manage and monitor all your email marketing broadcasts" />

      <div className="p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8 max-w-7xl mx-auto w-full">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Email Campaigns</h2>
            <p className="text-xs text-slate-500">Send one-off newsletters, product releases, or promotional broadcasts.</p>
          </div>
          <Link
            href="/campaigns/create"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] shadow-xs transition-all active:scale-95 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Campaign</span>
          </Link>
        </div>

        {/* 4 Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Campaigns</span>
            <p className="text-2xl font-extrabold text-slate-900 mt-2">{formatNumber(totalBroadcasts)}</p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Recipients</span>
            <p className="text-2xl font-extrabold text-slate-900 mt-2">{formatNumber(totalSent)}</p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Successfully Delivered</span>
            <p className="text-2xl font-extrabold text-emerald-600 mt-2">{formatNumber(totalDelivered)}</p>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Average Open Rate</span>
            <p className="text-2xl font-extrabold text-purple-600 mt-2">{avgOpenRate}%</p>
          </div>
        </div>

        {/* Campaigns Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          {broadcasts.length === 0 ? (
            <div className="p-16 text-center">
              <Send className="w-12 h-12 text-slate-300 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-800">No campaigns created yet</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Ready to reach your audience? Build and broadcast your first campaign now.
              </p>
              <Link
                href="/campaigns/create"
                className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-xs transition-all active:scale-95"
              >
                <Plus className="w-4 h-4" />
                Create Campaign
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-6">Campaign</th>
                    <th className="py-3.5 px-6">Audience</th>
                    <th className="py-3.5 px-6">Recipients</th>
                    <th className="py-3.5 px-6">Delivered</th>
                    <th className="py-3.5 px-6">Status</th>
                    <th className="py-3.5 px-6">Date</th>
                    <th className="py-3.5 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {broadcasts.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-4 px-6 font-semibold text-slate-900">
                        <Link href={`/campaigns/${b.id}`} className="hover:text-indigo-600 transition-colors">
                          {b.title || b.subject}
                        </Link>
                        <p className="text-xs text-slate-400 font-normal truncate max-w-xs">{b.subject}</p>
                      </td>
                      <td className="py-4 px-6 text-slate-600">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700">
                          {b.audienceType}
                        </span>
                      </td>
                      <td className="py-4 px-6 text-slate-700 font-medium">{formatNumber(b.recipientsCount)}</td>
                      <td className="py-4 px-6 text-emerald-600 font-semibold">{formatNumber(b.deliveredCount)}</td>
                      <td className="py-4 px-6">
                        <CampaignStatusBadge status={b.status} />
                        {b.status === 'SCHEDULED' && b.scheduledAt && (
                          <p className="text-[11px] text-slate-400 mt-1">for {formatDate(b.scheduledAt)}</p>
                        )}
                      </td>
                      <td className="py-4 px-6 text-slate-500 text-xs">{formatDate(b.sentAt || b.createdAt)}</td>
                      <td className="py-4 px-6 text-right">
                        <Link
                          href={`/campaigns/${b.id}`}
                          className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition-colors"
                        >
                          View Details →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
