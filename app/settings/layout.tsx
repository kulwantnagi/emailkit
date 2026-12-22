'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutGrid } from 'lucide-react';
import { Header } from '@/components/Header';
import { SettingsProvider, useSettings } from './_components/SettingsContext';
import { SETTINGS_GROUPS, settingsHref } from './_components/pages';

function NavLink({
  href,
  active,
  icon: Icon,
  label,
  attention,
}: {
  href: string;
  active: boolean;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  attention?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm whitespace-nowrap transition-colors ${
        active ? 'bg-[#1A1A1A] text-white' : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
      }`}
    >
      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-stone-400'}`} />
      <span className="flex-1">{label}</span>
      {attention && (
        <>
          <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" aria-hidden="true" />
          <span className="sr-only">(needs attention)</span>
        </>
      )}
    </Link>
  );
}

function SettingsNav() {
  const pathname = usePathname() || '/settings';
  const { pagesWithErrors } = useSettings();
  const flagged = new Set(pagesWithErrors.map((page) => page.slug));
  const row = useRef<HTMLDivElement>(null);

  // On phones the menu is one sideways row: bring the current page into view.
  useEffect(() => {
    const container = row.current;
    const current = container?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!container || !current) return;
    container.scrollLeft = current.offsetLeft - (container.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);

  return (
    <nav aria-label="Settings">
      {/* Phones and tablets: one scrollable row. */}
      <div ref={row} className="relative lg:hidden -mx-4 px-4 sm:-mx-6 sm:px-6 overflow-x-auto">
        <div className="flex gap-1 pb-1 w-max">
          <NavLink href="/settings" active={pathname === '/settings'} icon={LayoutGrid} label="Overview" />
          {SETTINGS_GROUPS.flatMap((group) => group.pages).map((page) => (
            <NavLink
              key={page.slug}
              href={settingsHref(page.slug)}
              active={pathname.startsWith(settingsHref(page.slug))}
              icon={page.icon}
              label={page.label}
              attention={flagged.has(page.slug)}
            />
          ))}
        </div>
      </div>

      {/* Desktop: grouped list beside the content. */}
      <div className="hidden lg:block space-y-5">
        <NavLink href="/settings" active={pathname === '/settings'} icon={LayoutGrid} label="Overview" />
        {SETTINGS_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="px-3 mb-1.5 text-[11px] font-medium uppercase tracking-wide text-stone-400">{group.label}</p>
            <div className="space-y-0.5">
              {group.pages.map((page) => (
                <NavLink
                  key={page.slug}
                  href={settingsHref(page.slug)}
                  active={pathname.startsWith(settingsHref(page.slug))}
                  icon={page.icon}
                  label={page.label}
                  attention={flagged.has(page.slug)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header title="Settings" subtitle="Email delivery, sender identity, branding and compliance" />
      <div className="w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-10 py-8">
        <SettingsProvider>
          <div className="flex flex-col lg:flex-row gap-6 lg:gap-10">
            <aside className="lg:w-56 shrink-0 lg:sticky lg:top-6 lg:self-start">
              <SettingsNav />
            </aside>
            <div className="flex-1 min-w-0 max-w-3xl space-y-6">{children}</div>
          </div>
        </SettingsProvider>
      </div>
    </>
  );
}
