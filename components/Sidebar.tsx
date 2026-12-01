'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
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
  PanelLeftClose,
  PanelLeftOpen,
  X,
  ShieldCheck,
} from 'lucide-react';
import { useNavState } from './navigation/NavStateContext';

const navigation = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard },
  { name: 'Campaigns', href: '/campaigns', icon: Send },
  { name: 'Sequences', href: '/sequences', icon: ListOrdered },
  { name: 'Forms & Pages', href: '/forms', icon: FormInput },
  { name: 'Automations', href: '/automations', icon: Zap },
  { name: 'Subscribers', href: '/contacts', icon: Users },
  { name: 'Segments', href: '/segments', icon: Layers },
  { name: 'Tags', href: '/tags', icon: TagIcon },
  { name: 'Analytics', href: '/analytics', icon: BarChart3 },
  { name: 'Templates', href: '/templates', icon: FileCode },
  { name: 'Team Members', href: '/team', icon: ShieldCheck },
  { name: 'Settings', href: '/settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const { isMobileOpen, closeMobile, isDesktopCollapsed, toggleDesktopCollapse } = useNavState();

  // Hide global left sidebar on fullscreen visual automation canvas builder, embed pages, auth pages and the public unsubscribe page
  if (
    (pathname?.startsWith('/automations/') && pathname !== '/automations') ||
    pathname?.startsWith('/embed/') ||
    pathname === '/unsubscribe' ||
    pathname === '/preferences' ||
    pathname === '/subscribed' ||
    pathname?.startsWith('/auth/')
  ) {
    return null;
  }

  /* Full Expanded Navigation Content (for Desktop Expanded & Mobile Drawer) */
  const fullNavContent = (
    <div className="flex flex-col justify-between h-full min-h-screen">
      <div>
        {/* Brand Header */}
        <div className="px-6 py-5 border-b border-[#E5E5DF] flex items-center justify-between">
          <Link href="/" onClick={closeMobile} className="block text-left group">
            <div className="flex items-center justify-start">
              <img
                src="/logo.png"
                alt="AI Growth Skool"
                className="h-12 w-auto object-contain object-left transition-transform group-hover:scale-102"
              />
            </div>
            <div className="mt-2 flex items-center justify-start gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#8BE600]" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Email Platform
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1">
            {/* Desktop collapse button */}
            <button
              type="button"
              onClick={toggleDesktopCollapse}
              className="hidden lg:flex p-1.5 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Collapse sidebar to icon rail"
              aria-label="Collapse sidebar to icon rail"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>

            {/* Mobile close button */}
            <button
              type="button"
              onClick={closeMobile}
              className="lg:hidden p-1.5 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="p-4 space-y-1.5">
          {navigation.map((item) => {
            const isActive =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={closeMobile}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs tracking-wide transition-all ${
                  isActive
                    ? 'bg-[#8BE600] text-[#0B0B0B] shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100/80 font-medium'
                }`}
              >
                <item.icon
                  className={`w-4 h-4 ${isActive ? 'text-[#0B0B0B]' : 'text-slate-400'}`}
                />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );

  /* Collapsed Icon-Only Navigation Content (Compact Icon Rail) */
  const collapsedNavContent = (
    <div className="flex flex-col justify-between h-full min-h-screen py-4 w-full">
      <div>
        {/* Brand Icon Monogram */}
        <div className="pb-4 mb-3 border-b border-[#E5E5DF] flex flex-col items-center gap-2">
          <Link href="/" className="block p-1 group" title={`${process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit'} Dashboard`}>
            <img
              src="/mark.png"
              alt={process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit'}
              className="h-7 w-7 object-contain transition-transform group-hover:scale-108"
            />
          </Link>

          {/* Quick expand button under logo */}
          <button
            type="button"
            onClick={toggleDesktopCollapse}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <PanelLeftOpen className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Centered Icons Navigation */}
        <nav className="space-y-1.5 px-2">
          {navigation.map((item) => {
            const isActive =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                title={item.name}
                className={`w-10 h-10 mx-auto flex items-center justify-center rounded-xl transition-all group relative ${
                  isActive
                    ? 'bg-[#8BE600] text-[#0B0B0B] font-bold shadow-xs'
                    : 'text-slate-500 hover:text-slate-950 hover:bg-slate-100'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-[#0B0B0B]' : 'text-slate-500'}`} />
                <span className="sr-only">{item.name}</span>

                {/* Subtle active indicator dot */}
                {isActive && (
                  <span className="absolute -right-1 w-1.5 h-1.5 rounded-full bg-[#111111]" />
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Expand Toggle Button at Bottom */}
      <div className="pt-3 border-t border-[#E5E5DF] flex justify-center">
        <button
          type="button"
          onClick={toggleDesktopCollapse}
          className="p-2 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          title="Expand sidebar"
          aria-label="Expand sidebar"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar: Switches between Full (w-64) and Collapsed Icon Rail (w-[70px]) */}
      <aside
        className={`hidden lg:flex bg-white text-slate-900 flex-col shrink-0 border-r border-[#E5E5DF] min-h-screen transition-all duration-200 ease-in-out ${
          isDesktopCollapsed ? 'w-[70px]' : 'w-64'
        }`}
      >
        {isDesktopCollapsed ? collapsedNavContent : fullNavContent}
      </aside>

      {/* Mobile/Tablet Slide-over Drawer (always full expanded layout) */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
            onClick={closeMobile}
          />
          {/* Slide-over panel */}
          <aside className="relative w-72 max-w-[85vw] bg-white text-slate-900 flex flex-col justify-between shrink-0 shadow-2xl border-r border-[#E5E5DF] h-full z-10 animate-in slide-in-from-left duration-200 overflow-y-auto">
            {fullNavContent}
          </aside>
        </div>
      )}
    </>
  );
}
