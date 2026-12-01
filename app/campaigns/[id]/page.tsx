import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { Header } from '@/components/Header';
import { formatDate, formatNumber } from '@/lib/utils';
import { ArrowLeft, CheckCircle2, AlertCircle, Clock, Send, Eye, Users, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import { CampaignActions } from '@/components/campaigns/CampaignActions';
import { CampaignStatusBadge } from '@/components/campaigns/StatusBadge';
import { rate, summariseLinkClicks, type LinkStat } from '@/lib/analytics/reports';

export const revalidate = 0;

export default async function CampaignDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let broadcast: any = null;
  let childResends: any[] = [];
  let links: LinkStat[] = [];

  try {
    broadcast = await db.broadcast.findUnique({
      where: { id },
      include: {
        segment: true,
        // The latest 200 only: a big campaign has far too many rows to render.
        recipients: {
          orderBy: { createdAt: 'desc' },
          take: 200,
        },
      },
    });

    if (broadcast) {
      childResends = await db.broadcast.findMany({
        where: { resendParentId: id },
        orderBy: { createdAt: 'desc' },
      });
      links = summariseLinkClicks(
        await db.emailClick.findMany({
          where: { broadcastId: id },
          select: { url: true, emailLogId: true },
          take: 20000,
        })
      );
    }
  } catch (err) {
    console.error('Failed to load campaign details:', err);
  }

  if (!broadcast) {
    notFound();
  }

  const delivered = broadcast.deliveredCount || 0;
  const processedCount = delivered + (broadcast.failedCount || 0);
  const stats = [
    { label: 'Recipients', value: formatNumber(broadcast.recipientsCount), note: null as string | null, tone: 'text-slate-900' },
    { label: 'Delivered', value: formatNumber(delivered), note: `${rate(delivered, broadcast.recipientsCount)}% of recipients`, tone: 'text-emerald-600' },
    { label: 'Opened', value: formatNumber(broadcast.openedCount), note: `${rate(broadcast.openedCount, delivered)}% of delivered`, tone: 'text-purple-600' },
    { label: 'Clicked', value: formatNumber(broadcast.clickedCount), note: `${rate(broadcast.clickedCount, delivered)}% of delivered`, tone: 'text-blue-600' },
    { label: 'Unsubscribed', value: formatNumber(broadcast.unsubscribedCount), note: `${rate(broadcast.unsubscribedCount, delivered)}% of delivered`, tone: 'text-amber-600' },
    { label: 'Bounced', value: formatNumber(broadcast.bouncedCount), note: `${rate(broadcast.bouncedCount, delivered)}% of delivered`, tone: 'text-rose-600' },
    { label: 'Spam complaints', value: formatNumber(broadcast.complaintCount), note: `${rate(broadcast.complaintCount, delivered)}% of delivered`, tone: 'text-rose-600' },
    { label: 'Failed to send', value: formatNumber(broadcast.failedCount), note: null, tone: 'text-slate-700' },
  ];
  const recipientTone: Record<string, string> = {
    DELIVERED: 'bg-emerald-50 text-emerald-700',
    OPENED: 'bg-purple-50 text-purple-700',
    CLICKED: 'bg-blue-50 text-blue-700',
    FAILED: 'bg-rose-50 text-rose-700',
    BOUNCED: 'bg-rose-50 text-rose-700',
  };

  // Calculate combined metrics
  const additionalOpens = childResends.reduce((acc, c) => acc + (c?.openedCount || 0), 0);
  const totalCombinedOpens = (broadcast.openedCount || 0) + additionalOpens;
  const deliveryRate =
    (broadcast.recipientsCount || 0) > 0
      ? (((broadcast.deliveredCount || 0) / broadcast.recipientsCount) * 100).toFixed(1)
      : '0.0';

  return (
    <>
      <Header title="Campaign Report" subtitle={broadcast.title || broadcast.subject} />

      <div className="p-8 max-w-7xl mx-auto w-full space-y-8">
        {/* Navigation Bar */}
        <div className="flex items-center justify-between">
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Campaigns</span>
          </Link>
          <div className="flex items-center gap-2">
            {broadcast.isResend && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                <RefreshCw className="w-3 h-3" />
                Resend Run
              </span>
            )}
            <CampaignStatusBadge status={broadcast.status} />
          </div>
        </div>

        {/* Campaign Header Card */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900">{broadcast.title || broadcast.subject}</h2>
            <p className="text-xs text-slate-500">
              Subject: <strong className="text-slate-700">{broadcast.subject}</strong>
            </p>
            {broadcast.previewText && (
              <p className="text-xs text-slate-400">Preview: {broadcast.previewText}</p>
            )}
            <p className="text-[11px] text-slate-400 mt-2">
              {broadcast.status === 'SCHEDULED' && broadcast.scheduledAt
                ? `Scheduled for ${formatDate(broadcast.scheduledAt)}`
                : broadcast.status === 'SENDING'
                  ? `Sending: ${formatNumber(processedCount)} of about ${formatNumber(broadcast.recipientsCount)} done`
                  : `Sent at ${formatDate(broadcast.sentAt || broadcast.createdAt)}`}{' '}
              • Sender:{' '}
              {broadcast.senderName || 'Default'} ({broadcast.senderEmail || 'Default'})
            </p>
          </div>

          <CampaignActions
            broadcast={{
              id: broadcast.id,
              title: broadcast.title,
              subject: broadcast.subject,
              status: broadcast.status,
              isResend: broadcast.isResend,
              resendParentId: broadcast.resendParentId,
              recipientsCount: broadcast.recipientsCount,
              openedCount: broadcast.openedCount,
            }}
            childResends={childResends}
          />
        </div>

        {/* Resend Cumulative Summary if child resends exist */}
        {childResends.length > 0 && (
          <div className="bg-gradient-to-r from-[#0B0B0B] to-[#1a1a1a] rounded-3xl p-6 text-white shadow-md border border-[#222222]">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#8BE600] text-[#0B0B0B] flex items-center justify-center font-black">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white flex items-center gap-2">
                    Resend to Unopens Boost
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#8BE600]/20 text-[#8BE600] border border-[#8BE600]/30">
                      +{additionalOpens} extra opens
                    </span>
                  </h3>
                  <p className="text-xs text-[#9E9E95]">
                    Aggregated total reach across initial send and follow-up campaign
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-6">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-[#8E8E85] font-bold">Original Opens</span>
                  <p className="text-xl font-bold text-white mt-0.5">{broadcast.openedCount}</p>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-[#8E8E85] font-bold">Resend Opens</span>
                  <p className="text-xl font-bold text-[#8BE600] mt-0.5">+{additionalOpens}</p>
                </div>
                <div className="pl-4 border-l border-white/10">
                  <span className="text-[10px] uppercase tracking-wider text-[#8E8E85] font-bold">Total Reach</span>
                  <p className="text-2xl font-black text-white mt-0.5">{totalCombinedOpens}</p>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap gap-2 text-xs">
              <span className="text-[#8E8E85]">Resend Campaigns:</span>
              {childResends.map((cr: any) => (
                <Link
                  key={cr.id}
                  href={`/campaigns/${cr.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[#8BE600] font-semibold transition-colors"
                >
                  <span>{cr.subject}</span>
                  <span className="text-[#9E9E95]">({cr.openedCount} opens)</span>
                  <ArrowLeft className="w-3 h-3 rotate-180" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Results */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((stat) => (
            <div key={stat.label} className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{stat.label}</span>
              <p className={`text-2xl font-extrabold mt-2 ${stat.tone}`}>{stat.value}</p>
              {stat.note && <p className="text-[11px] text-slate-400 mt-1">{stat.note}</p>}
            </div>
          ))}
        </div>

        {/* Link clicks */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100">
            <h3 className="font-bold text-base text-slate-900">Link clicks</h3>
            <p className="text-xs text-slate-500">
              Which links people clicked. &ldquo;People&rdquo; counts each recipient once per link.
            </p>
          </div>
          {links.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-xs">No link clicks recorded for this campaign yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-6">Link</th>
                    <th className="py-3 px-6 text-right">People</th>
                    <th className="py-3 px-6 text-right">Total clicks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {links.map((link) => (
                    <tr key={link.url}>
                      <td className="py-3.5 px-6 text-xs text-slate-700 break-all">{link.url}</td>
                      <td className="py-3.5 px-6 text-right font-bold text-slate-900">{formatNumber(link.uniqueClicks)}</td>
                      <td className="py-3.5 px-6 text-right text-slate-600">{formatNumber(link.totalClicks)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recipients Delivery Log Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-base text-slate-900">Delivery Logs</h3>
              <p className="text-xs text-slate-500">Individual delivery status for each recipient</p>
            </div>
            <span className="text-xs font-semibold text-slate-400">
              {broadcast.recipients.length >= 200 ? 'Latest 200 shown' : `${broadcast.recipients.length} recipients`}
            </span>
          </div>

          {broadcast.recipients.length === 0 ? (
            <div className="p-12 text-center text-slate-400 text-xs">No recipient records logged yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-6">Recipient</th>
                    <th className="py-3 px-6">Status</th>
                    <th className="py-3 px-6">Timestamp</th>
                    <th className="py-3 px-6">Notes / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {broadcast.recipients.map((r: any) => (
                    <tr key={r.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-6 font-medium text-slate-800">
                        {r.email}
                        {r.name && <span className="block text-xs text-slate-400">{r.name}</span>}
                      </td>
                      <td className="py-3.5 px-6">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            recipientTone[r.status] || 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-xs text-slate-500">{formatDate(r.deliveredAt || r.createdAt)}</td>
                      <td className="py-3.5 px-6 text-xs text-slate-400 font-mono truncate max-w-xs">{r.error || '-'}</td>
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
