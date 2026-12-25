'use client';

import React, { useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
import { useNavState } from './navigation/NavStateContext';
import type { HealthSummary } from '@/lib/dashboard/health';
import { PAGE_CLASS } from '@/lib/ui/page';

/* Kept for the whole visit: the strip shows on every page and needn't refetch on each one. */
let cachedHealth: HealthSummary | null = null;
let pendingHealth: Promise<HealthSummary | null> | null = null;

function loadHealth(): Promise<HealthSummary | null> {
  if (cachedHealth) return Promise.resolve(cachedHealth);
  pendingHealth ??= fetch('/api/health-summary')
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => (cachedHealth = json?.data ?? null))
    .catch(() => null)
    .finally(() => (pendingHealth = null));
  return pendingHealth;
}

function pct(value: number) {
  if (value === 0 || value >= 99.95) return `${Math.round(value)}%`;
  const s = value < 10 ? value.toFixed(1) : String(Math.round(value));
  return `${s.replace(/\.0$/, '')}%`;
}

function StatusStrip() {
  const { toggleMobile } = useNavState();
  const [health, setHealth] = useState<HealthSummary | null>(cachedHealth);

  useEffect(() => {
    let live = true;
    loadHealth().then((h) => live && setHealth(h));
    return () => {
      live = false;
    };
  }, []);

  const items = health
    ? [
        ['Delivered', pct(health.deliveredPct)],
        ['Bounces', pct(health.bouncePct)],
        ['Refused (spam or blocklist)', pct(health.refusedPct)],
        ['Complaints', pct(health.complaintPct)],
        ['Unsubscribes', pct(health.unsubscribePct)],
      ]
    : [];

  return (
    <div className="sticky top-0 z-30 h-11 shrink-0 bg-white/90 backdrop-blur border-b border-[#ECE8E2] px-4 sm:px-6 flex items-center justify-between gap-4 text-[13px]">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={toggleMobile}
          aria-label="Open navigation"
          className="lg:hidden -ml-1.5 rounded-lg p-1.5 text-[#6E6A64] hover:bg-[#F5F2EE] hover:text-[#1A1A1A]"
        >
          <Menu className="h-[18px] w-[18px]" />
        </button>

        {health ? (
          <div className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap">
            <span className="flex items-center gap-1.5 font-medium text-[#1A1A1A]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${health.healthy ? 'bg-[#2E9E5B]' : 'bg-[#D97706]'}`}
              />
              {health.healthy ? 'Healthy' : 'Needs attention'}
            </span>
            {items.map(([label, value]) => (
              <span key={label} className="hidden sm:flex items-center gap-2 text-[#6E6A64]">
                <span className="text-[#CFC9C1]">·</span>
                <span>
                  {label} <span className="font-medium text-[#1A1A1A]">{value}</span>
                </span>
              </span>
            ))}
          </div>
        ) : (
          <span className="h-3 w-40 rounded bg-[#F3EFEA]" aria-hidden />
        )}
      </div>
      <span className="hidden sm:block shrink-0 text-[#8C877F]">Last 30 days</span>
    </div>
  );
}

/**
 * Top of every app page: the deliverability strip, then the page title.
 * Pages put their content under it in PAGE_CLASS (lib/ui/page.ts).
 */
export function Header({
  title,
  subtitle,
  actions,
  hideTitle = false,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  hideTitle?: boolean;
}) {
  return (
    <>
      <StatusStrip />
      {!hideTitle && title && (
        <div className={`${PAGE_CLASS} pt-8 sm:pt-10 pb-0`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h1 className="text-[26px] sm:text-[30px] leading-tight font-normal tracking-[-0.02em] text-[#1A1A1A]">
                {title}
              </h1>
              {subtitle && <p className="mt-1.5 text-sm text-[#6E6A64]">{subtitle}</p>}
            </div>
            {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
          </div>
        </div>
      )}
    </>
  );
}
