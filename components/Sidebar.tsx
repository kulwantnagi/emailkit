'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutGrid,
  Send,
  Zap,
  Users,
  Layers,
  FileCode,
  Settings,
  FormInput,
  ListOrdered,
  BarChart3,
  Tag as TagIcon,
  ShieldCheck,
  Webhook,
  LogOut,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
} from 'lucide-react';
import { useNavState } from './navigation/NavStateContext';
import { authClient } from '@/lib/auth/client';
import { BrandMark } from './BrandLogo';
import { useBrand } from './brand/useBrand';
import { BrandFavicon } from './brand/BrandFavicon';

const CUSTOM_MARK = Boolean((process.env.NEXT_PUBLIC_LOGO_URL || '').trim());

type NavItem = { name: string; href: string; icon: LucideIcon };

/* Groups are split by a hairline in the rail, as in the dashboard design. */
const groups: NavItem[][] = [
  [{ name: 'Dashboard', href: '/', icon: LayoutGrid }],
  [
    { name: 'Campaigns', href: '/campaigns', icon: Send },
    { name: 'Sequences', href: '/sequences', icon: ListOrdered },
    { name: 'Automations', href: '/automations', icon: Zap },
    { name: 'Webhooks', href: '/webhooks', icon: Webhook },
    { name: 'Forms & Pages', href: '/forms', icon: FormInput },
    { name: 'Templates', href: '/templates', icon: FileCode },
  ],
  [
    { name: 'Subscribers', href: '/contacts', icon: Users },
    { name: 'Segments', href: '/segments', icon: Layers },
    { name: 'Tags', href: '/tags', icon: TagIcon },
  ],
  [{ name: 'Analytics', href: '/analytics', icon: BarChart3 }],
];

const footer: NavItem[] = [
  { name: 'Team', href: '/team', icon: ShieldCheck },
  { name: 'Settings', href: '/settings', icon: Settings },
];

function isActivePath(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

function useSignOut() {
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    setBusy(true);
    try {
      await authClient.signOut({
        fetchOptions: { onSuccess: () => (window.location.href = '/auth/sign-in') },
      });
    } catch {
      window.location.href = '/auth/sign-in';
    }
  };
  return { busy, signOut };
}

/* A rail button with a tooltip that appears on hover and keyboard focus. */
function RailLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-label={item.name}
      aria-current={active ? 'page' : undefined}
      className={`group relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
        active
          ? 'bg-white text-[#B4693A] border border-[#E6E0D8] shadow-[0_1px_2px_rgba(26,26,26,0.06)]'
          : 'text-[#6E6A64] border border-transparent hover:bg-[#ECE7E0] hover:text-[#1A1A1A]'
      }`}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
      <span
        role="tooltip"
        className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#1A1A1A] px-2.5 py-1 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {item.name}
      </span>
    </Link>
  );
}

function Divider() {
  return <div className="mx-auto my-3 h-px w-8 bg-[#E3DDD5]" />;
}

/* One labelled entry: used by the open desktop sidebar and the phone drawer. */
function NavRow({ item, active, onClick }: { item: NavItem; active: boolean; onClick?: () => void }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm transition-colors ${
        active
          ? 'bg-white text-[#1A1A1A] border border-[#E6E0D8] font-medium shadow-[0_1px_2px_rgba(26,26,26,0.06)]'
          : 'text-[#6E6A64] border border-transparent hover:bg-[#ECE7E0] hover:text-[#1A1A1A]'
      }`}
    >
      <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-[#B4693A]' : ''}`} strokeWidth={1.75} />
      <span className="truncate">{item.name}</span>
    </Link>
  );
}

const toggleBtn =
  'flex h-8 w-8 items-center justify-center rounded-lg text-[#6E6A64] transition-colors hover:bg-[#ECE7E0] hover:text-[#1A1A1A]';

export function Sidebar() {
  const pathname = usePathname() || '/';
  const { isMobileOpen, closeMobile, isDesktopCollapsed, toggleDesktopCollapse } = useNavState();
  const { busy, signOut } = useSignOut();
  // Logo and favicon uploaded in Settings take the place of the built-in mark.
  const brand = useBrand();

  // No app chrome on the automation canvas, embeds, auth and the public subscriber pages.
  if (
    (pathname.startsWith('/automations/') && pathname !== '/automations') ||
    pathname.startsWith('/embed/') ||
    pathname === '/unsubscribe' ||
    pathname === '/preferences' ||
    pathname === '/subscribed' ||
    pathname === '/kept' ||
    pathname.startsWith('/auth/')
  ) {
    return null;
  }

  const appName = process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit';
  const favicon = brand?.faviconUrl ?? null;
  const logo = brand?.logoUrl ?? null;
  const markTile = `flex shrink-0 items-center justify-center overflow-hidden rounded-xl ${
    CUSTOM_MARK || favicon ? 'bg-white border border-[#E6E0D8]' : ''
  }`;
  const mark = (tile: number, inner: number) =>
    favicon ? (
      <img src={favicon} alt="" style={{ width: inner, height: inner }} className="object-contain" />
    ) : (
      <BrandMark size={CUSTOM_MARK ? inner : tile} />
    );

  /* Collapsed: icons only, names in tooltips. */
  const rail = (
    <div className="flex h-full flex-col items-center py-4">
      <Link
        href="/"
        aria-label={`${appName} dashboard`}
        className={`h-10 w-10 ${markTile}`}
      >
        {mark(40, 24)}
      </Link>
      <button
        type="button"
        onClick={toggleDesktopCollapse}
        aria-label="Expand sidebar"
        title="Expand sidebar"
        className={`${toggleBtn} mt-2 mb-2`}
      >
        <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
      </button>

      <nav aria-label="Main" className="flex flex-col items-center">
        {groups.map((group, i) => (
          <React.Fragment key={i}>
            {i > 0 && <Divider />}
            <div className="flex flex-col items-center gap-1.5">
              {group.map((item) => (
                <RailLink key={item.href} item={item} active={isActivePath(pathname, item.href)} />
              ))}
            </div>
          </React.Fragment>
        ))}
      </nav>

      <div className="mt-auto flex flex-col items-center gap-1.5">
        <Divider />
        {footer.map((item) => (
          <RailLink key={item.href} item={item} active={isActivePath(pathname, item.href)} />
        ))}
        <button
          type="button"
          onClick={signOut}
          disabled={busy}
          aria-label="Sign out"
          className="group relative flex h-10 w-10 items-center justify-center rounded-xl text-[#6E6A64] transition-colors hover:bg-[#ECE7E0] hover:text-[#1A1A1A] disabled:opacity-50"
        >
          <LogOut className="h-[18px] w-[18px]" strokeWidth={1.75} />
          <span
            role="tooltip"
            className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#1A1A1A] px-2.5 py-1 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          >
            Sign out
          </span>
        </button>
      </div>
    </div>
  );

  /* Open: icons with names. On desktop the header button collapses it; on phones it closes the drawer. */
  const labelled = (mode: 'desktop' | 'mobile') => {
    const onNavigate = mode === 'mobile' ? closeMobile : undefined;
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-2 px-4 py-4">
          <Link
            href="/"
            onClick={onNavigate}
            aria-label={logo ? `${appName} dashboard` : undefined}
            className="flex min-w-0 items-center gap-2.5"
          >
            {logo ? (
              <img src={logo} alt={appName} className="h-9 w-auto max-w-[160px] object-contain object-left" />
            ) : (
              <>
                <span className={`h-9 w-9 ${markTile}`}>{mark(36, 20)}</span>
                <span className="truncate text-sm font-medium text-[#1A1A1A]">{appName}</span>
              </>
            )}
          </Link>
          {mode === 'desktop' ? (
            <button
              type="button"
              onClick={toggleDesktopCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className={toggleBtn}
            >
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : (
            <button type="button" onClick={closeMobile} aria-label="Close navigation" className={toggleBtn}>
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-3">
          {groups.map((group, i) => (
            <div key={i} className={`space-y-0.5 ${i > 0 ? 'mt-2 border-t border-[#E3DDD5] pt-2' : ''}`}>
              {group.map((item) => (
                <NavRow key={item.href} item={item} active={isActivePath(pathname, item.href)} onClick={onNavigate} />
              ))}
            </div>
          ))}
        </nav>

        <div className="space-y-0.5 border-t border-[#E3DDD5] p-3">
          {footer.map((item) => (
            <NavRow key={item.href} item={item} active={isActivePath(pathname, item.href)} onClick={onNavigate} />
          ))}
          <button
            type="button"
            onClick={signOut}
            disabled={busy}
            className="flex w-full items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 text-sm text-[#6E6A64] transition-colors hover:bg-[#ECE7E0] hover:text-[#1A1A1A] disabled:opacity-50"
          >
            <LogOut className="h-[18px] w-[18px]" strokeWidth={1.75} />
            Sign out
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <BrandFavicon />
      <aside
        className={`hidden lg:block sticky top-0 h-screen shrink-0 bg-[#F5F2EE] border-r border-[#E9E4DD] ${
          isDesktopCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        {isDesktopCollapsed ? rail : labelled('desktop')}
      </aside>

      {isMobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#1A1A1A]/40 backdrop-blur-[2px]" onClick={closeMobile} />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] bg-[#F5F2EE] border-r border-[#E9E4DD] shadow-2xl">
            {labelled('mobile')}
          </aside>
        </div>
      )}
    </>
  );
}
