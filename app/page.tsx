import React from 'react';
import Link from 'next/link';
import {
  Users,
  Mail,
  TrendingUp,
  TrendingDown,
  Check,
  AlertTriangle,
  ChevronRight,
  Zap,
  Eye,
  MousePointerClick,
  Send,
  UserMinus,
  CircleAlert,
  type LucideIcon,
} from 'lucide-react';
import { APP_NAME } from '@/lib/config/app';
import { db } from '@/lib/db';
import { Header } from '@/components/Header';
import { AlertBanner } from '@/components/dashboard/AlertBanner';
import { Greeting } from '@/components/dashboard/Greeting';
import { TimeAgo } from '@/components/dashboard/TimeAgo';
import { getHealthSummary, formatPct } from '@/lib/dashboard/health';
import { PAGE_CLASS } from '@/lib/ui/page';

export const revalidate = 0;

const DAY = 24 * 60 * 60 * 1000;

type ActivityKind = 'sent' | 'opened' | 'clicked' | 'bounced' | 'unsubscribed';
interface ActivityItem {
  subject: string;
  kind: ActivityKind;
  count: number;
  at: Date;
}

const ACTIVITY: Record<ActivityKind, { icon: LucideIcon; tile: string; verb: string }> = {
  sent: { icon: Send, tile: 'bg-[#F4EEEA] text-[#8A6F5C]', verb: 'Sent to' },
  opened: { icon: Eye, tile: 'bg-[#E9F4EC] text-[#2E8A50]', verb: 'Opened by' },
  clicked: { icon: MousePointerClick, tile: 'bg-[#EAF0FB] text-[#4A6FD1]', verb: 'Clicked by' },
  bounced: { icon: AlertTriangle, tile: 'bg-[#FDF3E4] text-[#B4691A]', verb: 'Bounced for' },
  unsubscribed: { icon: UserMinus, tile: 'bg-[#F3F1EE] text-[#6E6A64]', verb: 'Unsubscribed' },
};

const people = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'person' : 'people'}`;
const pctOf = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);

function triggerLabel(wf: { triggerType: string; triggerConfig: any }, tags: Map<string, string>, forms: Map<string, string>) {
  const node = (wf.triggerConfig?.canvasNodes || []).find((n: any) => n.type === 'TRIGGER');
  const cfg = node?.config || {};
  const type = cfg.triggerType || wf.triggerType;
  if (type === 'TAG_ADDED') return cfg.tagName || tags.get(cfg.tagId) || 'a tag is added';
  if (type === 'FORM_SUBMITTED') return cfg.formName || forms.get(cfg.formId) || 'a form is sent';
  if (type === 'SUBSCRIBER_CREATED') return 'new-subscriber';
  if (type === 'WEBHOOK') return 'webhook';
  return String(type || 'manual').toLowerCase().replace(/_/g, '-');
}

async function loadDashboard() {
  const now = Date.now();
  const since30 = new Date(now - 30 * DAY);
  const since60 = new Date(now - 60 * DAY);
  const since7 = new Date(now - 7 * DAY);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);

  const safe = <T,>(p: Promise<T>, fallback: T) => p.catch((err) => {
    console.error('Dashboard query failed:', err);
    return fallback;
  });

  const [
    totalContacts,
    subscribed,
    newThisMonth,
    sent30,
    sentPrev,
    opened30,
    openedPrev,
    health,
    lastCampaign,
    workflows,
    workflowCount,
    sendingNow,
    failedCampaigns,
    recentLogs,
  ] = await Promise.all([
    safe(db.contact.count(), 0),
    safe(db.contact.count({ where: { status: 'SUBSCRIBED' } }), 0),
    safe(db.contact.count({ where: { createdAt: { gte: monthStart } } }), 0),
    safe(db.emailLog.count({ where: { status: 'SENT', createdAt: { gte: since30 } } }), 0),
    safe(db.emailLog.count({ where: { status: 'SENT', createdAt: { gte: since60, lt: since30 } } }), 0),
    safe(db.emailLog.count({ where: { status: 'SENT', createdAt: { gte: since30 }, openedAt: { not: null } } }), 0),
    safe(db.emailLog.count({ where: { status: 'SENT', createdAt: { gte: since60, lt: since30 }, openedAt: { not: null } } }), 0),
    getHealthSummary(30),
    safe(
      db.broadcast.findFirst({
        where: { status: 'SENT' },
        orderBy: [{ sentAt: 'desc' }, { createdAt: 'desc' }],
        include: { segment: true },
      }),
      null,
    ),
    safe(db.workflow.findMany({ where: { status: 'ACTIVE' }, orderBy: { updatedAt: 'desc' }, take: 4 }), []),
    safe(db.workflow.count(), 0),
    safe(
      Promise.all([
        db.broadcast.count({ where: { status: 'SENDING' } }),
        db.workflowRun.count({ where: { status: 'RUNNING' } }),
      ]).then(([a, b]) => a + b),
      0,
    ),
    safe(db.broadcast.count({ where: { status: 'FAILED', updatedAt: { gte: since7 } } }), 0),
    safe(
      db.emailLog.findMany({
        where: {
          OR: [
            { createdAt: { gte: since7 } },
            { openedAt: { gte: since7 } },
            { clickedAt: { gte: since7 } },
            { bouncedAt: { gte: since7 } },
            { unsubscribedAt: { gte: since7 } },
          ],
        },
        select: { subject: true, status: true, createdAt: true, openedAt: true, clickedAt: true, bouncedAt: true, refusedAt: true, unsubscribedAt: true },
        orderBy: { createdAt: 'desc' },
        take: 3000,
      }),
      [],
    ),
  ]);

  const activeWorkflowCount = await safe(db.workflow.count({ where: { status: 'ACTIVE' } }), 0);

  // Automation stats: people in each flow now, finished, and open rate of its emails.
  const wfIds = workflows.map((w) => w.id);
  const [runGroups, tagRows, formRows] = await Promise.all([
    wfIds.length
      ? safe(db.workflowRun.groupBy({ by: ['workflowId', 'status'], where: { workflowId: { in: wfIds } }, _count: { _all: true } }), [] as any[])
      : Promise.resolve([] as any[]),
    safe(db.tag.findMany({ select: { id: true, name: true } }), []),
    safe(db.form.findMany({ select: { id: true, name: true } }), []),
  ]);
  const tags = new Map(tagRows.map((t) => [t.id, t.name]));
  const forms = new Map(formRows.map((f: any) => [f.id, f.name]));

  const wfEmails = wfIds.length
    ? await safe(
        db.emailLog.findMany({ where: { origin: 'WORKFLOW', createdAt: { gte: since30 } }, select: { originId: true, openedAt: true }, take: 5000 }),
        [],
      )
    : [];
  const runOwner = wfEmails.length
    ? new Map(
        (
          await safe(
            db.workflowRun.findMany({
              where: { id: { in: [...new Set(wfEmails.map((e) => e.originId).filter(Boolean) as string[])] } },
              select: { id: true, workflowId: true },
            }),
            [],
          )
        ).map((r) => [r.id, r.workflowId]),
      )
    : new Map<string, string>();

  const automations = workflows.map((wf) => {
    const runs = runGroups.filter((g) => g.workflowId === wf.id);
    const count = (statuses: string[]) => runs.filter((g) => statuses.includes(g.status)).reduce((a, g) => a + g._count._all, 0);
    const emails = wfEmails.filter((e) => e.originId && runOwner.get(e.originId) === wf.id);
    const opened = emails.filter((e) => e.openedAt).length;
    return {
      id: wf.id,
      name: wf.name,
      trigger: triggerLabel(wf as any, tags, forms),
      inNow: count(['PENDING', 'RUNNING', 'PAUSED_DELAY']),
      finished: count(['COMPLETED']),
      openRate: emails.length ? formatPct(pctOf(opened, emails.length)) : '–',
    };
  });

  // Recent activity: one line per email subject and event, newest first.
  const buckets = new Map<string, ActivityItem>();
  const add = (subject: string, kind: ActivityKind, at: Date | null) => {
    if (!at || at.getTime() < since7.getTime()) return;
    const key = `${kind}:${subject}`;
    const item = buckets.get(key);
    if (item) {
      item.count += 1;
      if (at > item.at) item.at = at;
    } else buckets.set(key, { subject, kind, count: 1, at });
  };
  let bounces7 = 0;
  let refused7 = 0;
  for (const log of recentLogs) {
    if (log.status === 'SENT') add(log.subject, 'sent', log.createdAt);
    add(log.subject, 'opened', log.openedAt);
    add(log.subject, 'clicked', log.clickedAt);
    if (!log.refusedAt) add(log.subject, 'bounced', log.bouncedAt);
    add(log.subject, 'unsubscribed', log.unsubscribedAt);
    if (log.refusedAt) {
      if (log.refusedAt >= since7) refused7 += 1;
    } else if (log.bouncedAt && log.bouncedAt >= since7) bounces7 += 1;
  }
  const activity = [...buckets.values()].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 7);

  const failedSends7 = await safe(db.emailLog.count({ where: { status: 'FAILED', createdAt: { gte: since7 } } }), 0);
  const complaints7 = await safe(db.suppression.count({ where: { reason: 'COMPLAINT', createdAt: { gte: since7 } } }), 0);

  return {
    totalContacts,
    subscribed,
    newThisMonth,
    sent30,
    sentPrev,
    openRate: pctOf(opened30, sent30),
    openRatePrev: sentPrev ? pctOf(openedPrev, sentPrev) : null,
    health,
    lastCampaign,
    automations,
    activeWorkflowCount,
    workflowCount,
    sendingNow,
    issues: { failedCampaigns, failedSends7, bounces7, refused7, complaints7 },
    activity,
  };
}

/* ---------- small pieces ---------- */

function Card({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return <section className={`rounded-2xl border border-[#E9E4DD] bg-white ${className}`}>{children}</section>;
}

function IconTile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F4EEEA] text-[#8A6F5C]">
      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
    </span>
  );
}

function Trend({ current, previous, suffix = '%' }: { current: number; previous: number | null; suffix?: string }) {
  if (previous === null || previous === 0) {
    if (current === 0) return <span className="text-[13px] text-[#8C877F]">No sends in the 30 days before</span>;
    return (
      <span className="flex items-center gap-1.5 text-[13px] text-[#6E6A64]">
        <span className="inline-flex items-center gap-1 rounded-md bg-[#E9F4EC] px-1.5 py-0.5 text-xs font-medium text-[#1F7A43]">
          <TrendingUp className="h-3 w-3" /> New
        </span>
        vs the 30 days before
      </span>
    );
  }
  const delta = suffix === '%' ? ((current - previous) / previous) * 100 : current - previous;
  const up = delta >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className="flex items-center gap-1.5 text-[13px] text-[#6E6A64]">
      <span
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${
          up ? 'bg-[#E9F4EC] text-[#1F7A43]' : 'bg-[#FCEDEA] text-[#B4412F]'
        }`}
      >
        <Icon className="h-3 w-3" />
        {up ? '+' : ''}
        {Math.round(delta)}
        {suffix}
      </span>
      vs the 30 days before
    </span>
  );
}

function StatCard({ label, value, aside, foot, href }: { label: string; value: string; aside: React.ReactNode; foot: React.ReactNode; href: string }) {
  return (
    <Link href={href} className="group block rounded-2xl border border-[#E9E4DD] bg-white p-5 transition-colors hover:border-[#D9D2C8]">
      <div className="flex items-start justify-between">
        <span className="text-[13px] text-[#6E6A64]">{label}</span>
        {aside}
      </div>
      <p className="mt-3 text-[28px] font-medium leading-none tracking-[-0.02em] text-[#1A1A1A]">{value}</p>
      <div className="mt-3">{foot}</div>
    </Link>
  );
}

function HealthPill({ healthy, stopped }: { healthy: boolean; stopped?: boolean }) {
  if (stopped) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-[#FBE9E7] px-2 py-0.5 text-xs font-medium text-[#B3261E]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#B3261E]" /> Sending stopped
      </span>
    );
  }
  return healthy ? (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#E9F4EC] px-2 py-0.5 text-xs font-medium text-[#1F7A43]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#2E9E5B]" /> Healthy
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#FDF3E4] px-2 py-0.5 text-xs font-medium text-[#9A5A12]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" /> Needs attention
    </span>
  );
}

function OutlineButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex h-8 items-center rounded-full border border-[#E2DDD6] bg-white px-3.5 text-[13px] font-medium text-[#1A1A1A] transition-colors hover:bg-[#F7F5F2]"
    >
      {children}
    </Link>
  );
}

/* ---------- page ---------- */

export default async function DashboardPage() {
  const d = await loadDashboard();
  const c = d.lastCampaign;
  const issues: string[] = [];
  if (d.issues.failedCampaigns) issues.push(`${d.issues.failedCampaigns} campaign${d.issues.failedCampaigns === 1 ? '' : 's'} failed to send`);
  if (d.issues.failedSends7) issues.push(`${d.issues.failedSends7} email${d.issues.failedSends7 === 1 ? '' : 's'} failed to send this week`);
  if (d.issues.bounces7) issues.push(`${d.issues.bounces7} bounce${d.issues.bounces7 === 1 ? '' : 's'} this week`);
  if (d.issues.refused7) issues.push(`${d.issues.refused7} email${d.issues.refused7 === 1 ? '' : 's'} refused (spam or blocklist) this week`);
  if (d.issues.complaints7) issues.push(`${d.issues.complaints7} spam report${d.issues.complaints7 === 1 ? '' : 's'} this week`);

  return (
    <>
      <Header hideTitle />

      <div className={`${PAGE_CLASS} py-8 sm:py-10 space-y-6`}>
        <AlertBanner />

        {/* Greeting */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-[26px] sm:text-[30px] leading-tight font-normal tracking-[-0.02em] text-[#1A1A1A]">
              <Greeting />
            </h1>
            <p className="mt-1.5 text-sm text-[#6E6A64]">
              {d.sent30 > 0 ? (
                <>
                  {APP_NAME} sent {d.sent30.toLocaleString()} email{d.sent30 === 1 ? '' : 's'} in the last 30 days, and{' '}
                  {formatPct(d.openRate)} were opened.
                </>
              ) : (
                <>{APP_NAME} hasn&apos;t sent any email in the last 30 days.</>
              )}
            </p>
          </div>
          <span className="inline-flex h-8 shrink-0 items-center gap-2 self-start rounded-full border border-[#E2DDD6] bg-white px-3.5 text-[13px] text-[#6E6A64]">
            <span className={`h-1.5 w-1.5 rounded-full ${d.sendingNow ? 'bg-[#2E9E5B] animate-pulse' : 'bg-[#BDB7AF]'}`} />
            {d.sendingNow ? 'Sending right now' : 'Quiet right now'}
          </span>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            href="/contacts"
            label="Total contacts"
            value={d.totalContacts.toLocaleString()}
            aside={<IconTile icon={Users} />}
            foot={
              <span className="text-[13px] text-[#6E6A64]">
                +{d.newThisMonth.toLocaleString()} this month, {d.subscribed.toLocaleString()} subscribed
              </span>
            }
          />
          <StatCard
            href="/campaigns"
            label="Emails sent"
            value={d.sent30.toLocaleString()}
            aside={<IconTile icon={Mail} />}
            foot={<Trend current={d.sent30} previous={d.sentPrev} />}
          />
          <StatCard
            href="/analytics"
            label="Open rate"
            value={formatPct(d.openRate)}
            aside={<IconTile icon={TrendingUp} />}
            foot={
              d.openRatePrev === null ? (
                <Trend current={d.sent30} previous={null} />
              ) : (
                <Trend current={d.openRate} previous={d.openRatePrev} suffix=" pts" />
              )
            }
          />
          <StatCard
            href="/settings"
            label="Deliverability"
            value={formatPct(d.health.deliveredPct)}
            aside={<HealthPill healthy={d.health.healthy} stopped={d.health.stopReason !== null} />}
            foot={
              <span className="text-[13px] text-[#6E6A64]">
                {d.health.stopReason ? `Stopped: ${d.health.stopReason}. ` : ''}
                {d.health.deliveredPct < 95 ? 'Some sends failed. ' : ''}Bounces {formatPct(d.health.bouncePct)}, refused (spam or blocklist) {formatPct(d.health.refusedPct)}, spam reports {formatPct(d.health.complaintPct)}
              </span>
            }
          />
        </div>

        {/* Needs attention */}
        {issues.length === 0 ? (
          <div className="flex items-center gap-3 text-sm text-[#6E6A64]">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E9F4EC] text-[#2E8A50]">
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
            </span>
            Nothing needs you right now. No failed sends, bounces or spam reports.
          </div>
        ) : (
          <div className="flex items-center gap-3 text-sm text-[#1A1A1A]">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FDF3E4] text-[#B4691A]">
              <CircleAlert className="h-3.5 w-3.5" strokeWidth={2} />
            </span>
            <span>
              Worth a look: {issues.join(', ')}.{' '}
              <Link href="/settings" className="text-[#6E6A64] underline underline-offset-2 hover:text-[#1A1A1A]">
                Check deliverability
              </Link>
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            {/* Last campaign */}
            <Card>
              {c ? (
                <Link href={`/campaigns/${c.id}`} className="group block p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="truncate text-[15px] font-medium text-[#1A1A1A]">{c.title || c.subject}</h2>
                      <p className="mt-1 text-[13px] text-[#6E6A64]">
                        Last campaign, sent <TimeAgo date={c.sentAt || c.createdAt} /> to {people(c.recipientsCount)}
                        {c.segment ? ` in ${c.segment.name}` : ''}
                      </p>
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-[#8C877F] transition-transform group-hover:translate-x-0.5" />
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-y-5 border-t border-[#EFEBE5] pt-5 sm:grid-cols-4">
                    {[
                      ['Opened', c.openedCount],
                      ['Clicked', c.clickedCount],
                      ['Bounced', c.bouncedCount],
                      ['Unsubscribed', c.unsubscribedCount],
                    ].map(([label, n], i) => (
                      <div key={label as string} className={`px-0 sm:px-4 ${i > 0 ? 'sm:border-l sm:border-[#EFEBE5]' : 'sm:pl-0'}`}>
                        <p className="text-[13px] text-[#6E6A64]">{label}</p>
                        <p className="mt-2 text-[22px] font-medium leading-none tracking-[-0.01em] text-[#1A1A1A]">
                          {formatPct(pctOf(n as number, c.deliveredCount || c.recipientsCount))}
                        </p>
                        <p className="mt-2 text-xs text-[#8C877F]">{(n as number).toLocaleString()}</p>
                      </div>
                    ))}
                  </div>
                </Link>
              ) : (
                <div className="flex items-center justify-between gap-4 p-5 sm:p-6">
                  <div>
                    <h2 className="text-[15px] font-medium text-[#1A1A1A]">No campaign sent yet</h2>
                    <p className="mt-1 text-[13px] text-[#6E6A64]">Your latest campaign&apos;s results will show here.</p>
                  </div>
                  <OutlineButton href="/campaigns/create">New campaign</OutlineButton>
                </div>
              )}
            </Card>

            {/* Automations */}
            <Card className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-[15px] font-medium text-[#1A1A1A]">Automations running</h2>
                  <p className="mt-1 text-[13px] text-[#6E6A64]">
                    {d.activeWorkflowCount} of {d.workflowCount} switched on
                  </p>
                </div>
                <OutlineButton href="/automations">All automations</OutlineButton>
              </div>

              {d.automations.length === 0 ? (
                <p className="mt-6 text-[13px] text-[#6E6A64]">None switched on. Turn one on to welcome or follow up with contacts.</p>
              ) : (
                <ul className="mt-5 space-y-4">
                  {d.automations.map((a) => (
                    <li key={a.id}>
                      <Link href={`/automations/${a.id}`} className="flex items-center gap-3 rounded-xl -mx-2 px-2 py-1.5 transition-colors hover:bg-[#F7F5F2]">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E9F4EC] text-[#2E8A50]">
                          <Zap className="h-4 w-4" strokeWidth={1.75} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-[#1A1A1A]">{a.name}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-[#6E6A64]">
                            Starts when <span className="ek-chip truncate">{a.trigger}</span>
                          </p>
                        </div>
                        <dl className="hidden shrink-0 grid-cols-3 gap-6 text-right sm:grid">
                          {[
                            ['in it now', a.inNow.toLocaleString()],
                            ['finished', a.finished.toLocaleString()],
                            ['opened', a.openRate],
                          ].map(([k, v]) => (
                            <div key={k} className="min-w-[52px]">
                              <dd className="text-sm font-medium text-[#1A1A1A]">{v}</dd>
                              <dt className="mt-0.5 text-xs text-[#8C877F]">{k}</dt>
                            </div>
                          ))}
                        </dl>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Recent activity */}
          <Card className="p-5 sm:p-6 self-start">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-[15px] font-medium text-[#1A1A1A]">Recent activity</h2>
                <p className="mt-1 text-[13px] text-[#6E6A64]">What&apos;s happening across {APP_NAME}</p>
              </div>
              <OutlineButton href="/campaigns">View all</OutlineButton>
            </div>

            {d.activity.length === 0 ? (
              <p className="mt-6 text-[13px] text-[#6E6A64]">Nothing in the last 7 days. Sends, opens and clicks will show here.</p>
            ) : (
              <ul className="mt-5 space-y-4">
                {d.activity.map((item) => {
                  const meta = ACTIVITY[item.kind];
                  const Icon = meta.icon;
                  return (
                    <li key={`${item.kind}:${item.subject}`} className="flex items-center gap-3">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${meta.tile}`}>
                        <Icon className="h-4 w-4" strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm text-[#1A1A1A]">{item.subject}</p>
                        <p className="mt-0.5 text-[13px] text-[#6E6A64]">
                          {item.kind === 'unsubscribed' ? `${people(item.count)} unsubscribed` : `${meta.verb} ${people(item.count)}`}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-[#8C877F]">
                        <TimeAgo date={item.at} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
