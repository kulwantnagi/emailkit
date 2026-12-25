import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { Header } from '@/components/Header';
import { formatDate, formatNumber } from '@/lib/utils';
import { ArrowLeft, CheckCircle2, AlertCircle, Clock, Send, Eye, Users, RefreshCw, Sparkles, TrendingUp } from 'lucide-react';
import { CampaignActions } from '@/components/campaigns/CampaignActions';
import { PausedBanner } from '@/components/campaigns/PausedBanner';
import { CampaignStatusBadge } from '@/components/campaigns/StatusBadge';
import { displayReason } from '@/lib/deliverability/bounce-reasons';
import { providerBreakdown, rate, summariseLinkClicks, type LinkStat, type ProviderRow } from '@/lib/analytics/reports';
import { INBOX_PROVIDER_LABELS } from '@/lib/deliverability/inbox-provider';

export const revalidate = 0;

export default async function CampaignDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let broadcast: any = null;
  let childResends: any[] = [];
  let links: LinkStat[] = [];
  let providers: ProviderRow[] = [];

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
          where: { broadcastId: id, machine: false },
          select: { url: true, emailLogId: true },
          take: 20000,
        })
      );
      providers = await providerBreakdown(id).catch((err) => {
        console.error('Failed to load results by inbox provider:', err);
        return [];
      });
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
    { label: 'Recipients', value: formatNumber(broadcast.recipientsCount), note: null as string | null, tone: 'text-stone-900' },
    { label: 'Delivered', value: formatNumber(delivered), note: `${rate(delivered, broadcast.recipientsCount)}% of recipients`, tone: 'text-emerald-600' },
    { label: 'Opened', value: formatNumber(broadcast.openedCount), note: `${rate(broadcast.openedCount, delivered)}% of delivered`, tone: 'text-purple-600' },
    { label: 'Clicked', value: formatNumber(broadcast.clickedCount), note: `${rate(broadcast.clickedCount, delivered)}% of delivered`, tone: 'text-blue-600' },
    { label: 'Unsubscribed', value: formatNumber(broadcast.unsubscribedCount), note: `${rate(broadcast.unsubscribedCount, delivered)}% of delivered`, tone: 'text-amber-600' },
    { label: 'Bounced', value: formatNumber(broadcast.bouncedCount), note: `${rate(broadcast.bouncedCount, delivered)}% of delivered`, tone: 'text-rose-600' },
    { label: 'Spam complaints', value: formatNumber(broadcast.complaintCount), note: `${rate(broadcast.complaintCount, delivered)}% of delivered`, tone: 'text-rose-600' },
    { label: 'Failed to send', value: formatNumber(broadcast.failedCount), note: null, tone: 'text-stone-700' },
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

      <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
        {/* Navigation Bar */}
        <div className="flex items-center justify-between">
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Campaigns</span>
          </Link>
          <div className="flex items-center gap-2">
            {broadcast.isResend && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                <RefreshCw className="w-3 h-3" />
                Resend Run
              </span>
            )}
            <CampaignStatusBadge status={broadcast.status} />
          </div>
        </div>

        {broadcast.status === 'PAUSED' && <PausedBanner broadcastId={broadcast.id} reason={broadcast.pausedReason} />}

        {/* Campaign Header Card */}
        <div className="bg-white p-6 rounded-2xl border border-stone-200/80  flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1">
            <h2 className="text-xl font-medium text-stone-900">{broadcast.title || broadcast.subject}</h2>
            <p className="text-xs text-stone-500">
              Subject: <strong className="text-stone-700">{broadcast.subject}</strong>
            </p>
            {broadcast.previewText && (
              <p className="text-xs text-stone-400">Preview: {broadcast.previewText}</p>
            )}
            <p className="text-[11px] text-stone-400 mt-2">
              {broadcast.status === 'SCHEDULED' && broadcast.scheduledAt
                ? `Scheduled for ${formatDate(broadcast.scheduledAt)}`
                : broadcast.status === 'SENDING'
                  ? `Sending: ${formatNumber(processedCount)} of about ${formatNumber(broadcast.recipientsCount)} done`
                  : broadcast.status === 'PAUSED'
                    ? `Paused after ${formatNumber(processedCount)} sent`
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
          <div className="bg-gradient-to-r from-[#1A1A1A] to-[#1a1a1a] rounded-2xl p-6 text-white shadow-md border border-[#222222]">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#1A1A1A] text-white flex items-center justify-center font-semibold">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-medium text-base text-white flex items-center gap-2">
                    Resend to Unopens Boost
                    <span className="text-[10px] font-semibold  px-2 py-0.5 rounded-full bg-[#E9F4EC] text-[#2E9E5B] border border-[#CFE5D5]">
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
                  <span className="text-[10px]  text-[#8E8E85] font-medium">Original Opens</span>
                  <p className="text-xl font-medium text-white mt-0.5">{broadcast.openedCount}</p>
                </div>
                <div>
                  <span className="text-[10px]  text-[#8E8E85] font-medium">Resend Opens</span>
                  <p className="text-xl font-medium text-[#2E9E5B] mt-0.5">+{additionalOpens}</p>
                </div>
                <div className="pl-4 border-l border-white/10">
                  <span className="text-[10px]  text-[#8E8E85] font-medium">Total Reach</span>
                  <p className="text-2xl font-medium tracking-[-0.02em] text-white mt-0.5">{totalCombinedOpens}</p>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap gap-2 text-xs">
              <span className="text-[#8E8E85]">Resend Campaigns:</span>
              {childResends.map((cr: any) => (
                <Link
                  key={cr.id}
                  href={`/campaigns/${cr.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-[#2E9E5B] font-semibold transition-colors"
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
            <div key={stat.label} className="bg-white rounded-2xl p-5 border border-stone-200/80 ">
              <span className="text-[11px] font-medium text-stone-400 ">{stat.label}</span>
              <p className={`text-2xl font-medium tracking-[-0.02em] mt-2 ${stat.tone}`}>{stat.value}</p>
              {stat.note && <p className="text-[11px] text-stone-400 mt-1">{stat.note}</p>}
            </div>
          ))}
        </div>

        {/* Results by inbox provider */}
        {providers.length > 0 && (
          <div className="bg-white rounded-2xl border border-stone-200/80  overflow-hidden">
            <div className="p-6 border-b border-stone-100">
              <h3 className="font-medium text-base text-stone-900">By inbox provider</h3>
              <p className="text-xs text-stone-500">
                Results by where the email landed. Opened counts people only, not scanners. Company addresses are under Other.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-stone-200/80 bg-stone-50/60 text-[11px] font-medium text-stone-500 ">
                    <th className="py-3 px-6">Provider</th>
                    <th className="py-3 px-6 text-right">Sent</th>
                    <th className="py-3 px-6 text-right">Delivered</th>
                    <th className="py-3 px-6 text-right">Opened (people)</th>
                    <th className="py-3 px-6 text-right">Clicked</th>
                    <th className="py-3 px-6 text-right">Bounced</th>
                    <th className="py-3 px-6 text-right">Refused</th>
                    <th className="py-3 px-6 text-right">Complained</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {providers.map((row) => (
                    <tr key={row.provider}>
                      <td className="py-3.5 px-6 font-medium text-stone-800">{INBOX_PROVIDER_LABELS[row.provider]}</td>
                      <td className="py-3.5 px-6 text-right font-medium text-stone-900">{formatNumber(row.sent)}</td>
                      <td className="py-3.5 px-6 text-right text-stone-600">{row.delivered === null ? '—' : formatNumber(row.delivered)}</td>
                      <td className="py-3.5 px-6 text-right text-stone-600">{formatNumber(row.opened)}</td>
                      <td className="py-3.5 px-6 text-right text-stone-600">{formatNumber(row.clicked)}</td>
                      <td className="py-3.5 px-6 text-right text-stone-600">{formatNumber(row.bounced)}</td>
                      <td className="py-3.5 px-6 text-right text-stone-600">{formatNumber(row.refused)}</td>
                      <td className="py-3.5 px-6 text-right text-stone-600">{formatNumber(row.complained)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Link clicks */}
        <div className="bg-white rounded-2xl border border-stone-200/80  overflow-hidden">
          <div className="p-6 border-b border-stone-100">
            <h3 className="font-medium text-base text-stone-900">Link clicks</h3>
            <p className="text-xs text-stone-500">
              Which links people clicked. &ldquo;People&rdquo; counts each recipient once per link.
            </p>
          </div>
          {links.length === 0 ? (
            <div className="p-10 text-center text-stone-400 text-xs">No link clicks recorded for this campaign yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-stone-200/80 bg-stone-50/60 text-[11px] font-medium text-stone-500 ">
                    <th className="py-3 px-6">Link</th>
                    <th className="py-3 px-6 text-right">People</th>
                    <th className="py-3 px-6 text-right">Total clicks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {links.map((link) => (
                    <tr key={link.url}>
                      <td className="py-3.5 px-6 text-xs text-stone-700 break-all">{link.url}</td>
                      <td className="py-3.5 px-6 text-right font-medium text-stone-900">{formatNumber(link.uniqueClicks)}</td>
                      <td className="py-3.5 px-6 text-right text-stone-600">{formatNumber(link.totalClicks)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recipients Delivery Log Table */}
        <div className="bg-white rounded-2xl border border-stone-200/80  overflow-hidden">
          <div className="p-6 border-b border-stone-100 flex items-center justify-between">
            <div>
              <h3 className="font-medium text-base text-stone-900">Delivery Logs</h3>
              <p className="text-xs text-stone-500">Individual delivery status for each recipient</p>
            </div>
            <span className="text-xs font-semibold text-stone-400">
              {broadcast.recipients.length >= 200 ? 'Latest 200 shown' : `${broadcast.recipients.length} recipients`}
            </span>
          </div>

          {broadcast.recipients.length === 0 ? (
            <div className="p-12 text-center text-stone-400 text-xs">No recipient records logged yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-stone-200/80 bg-stone-50/60 text-[11px] font-medium text-stone-500 ">
                    <th className="py-3 px-6">Recipient</th>
                    <th className="py-3 px-6">Status</th>
                    <th className="py-3 px-6">Timestamp</th>
                    <th className="py-3 px-6">Notes / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {broadcast.recipients.map((r: any) => (
                    <tr key={r.id} className="hover:bg-stone-50/60 transition-colors">
                      <td className="py-3.5 px-6 font-medium text-stone-800">
                        {r.email}
                        {r.name && <span className="block text-xs text-stone-400">{r.name}</span>}
                      </td>
                      <td className="py-3.5 px-6">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            recipientTone[r.status] || 'bg-stone-100 text-stone-600'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-xs text-stone-500">{formatDate(r.deliveredAt || r.createdAt)}</td>
                      <td className="py-3.5 px-6 text-xs text-stone-400 font-mono truncate max-w-xs">{displayReason(r.status, r.error) || '-'}</td>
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
