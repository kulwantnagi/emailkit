'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Users, Layers, Tag as TagIcon, BarChart3, UserPlus } from 'lucide-react';

interface SubscriberNavTabsProps {
  onAddSubscriber?: () => void;
  totalSubscribers?: number;
}

export function SubscriberNavTabs({ onAddSubscriber, totalSubscribers }: SubscriberNavTabsProps) {
  const pathname = usePathname();

  const tabs = [
    {
      name: 'Subscribers',
      href: '/contacts',
      icon: Users,
      isActive: pathname === '/contacts',
    },
    {
      name: 'Segments',
      href: '/segments',
      icon: Layers,
      isActive: pathname === '/segments',
    },
    {
      name: 'Tags',
      href: '/tags',
      icon: TagIcon,
      isActive: pathname === '/tags',
    },
    {
      name: 'Analytics',
      href: '/analytics',
      icon: BarChart3,
      isActive: pathname === '/analytics' || pathname === '/contacts/analytics',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              Subscribers
            </h1>
            {typeof totalSubscribers === 'number' && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#8BE600]/20 text-[#1B3600] border border-[#8BE600]/30">
                {totalSubscribers.toLocaleString()} confirmed
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Grow, segment, and analyze your audience engagement performance with Kit-level precision.
          </p>
        </div>

        {/* Right Action Button */}
        {onAddSubscriber ? (
          <button
            type="button"
            onClick={onAddSubscriber}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs bg-[#0B0B0B] text-white hover:bg-slate-800 transition-all shadow-xs active:scale-95 cursor-pointer shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#8BE600]" />
            <span>+ Add Subscribers</span>
          </button>
        ) : (
          <Link
            href="/contacts"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs bg-[#0B0B0B] text-white hover:bg-slate-800 transition-all shadow-xs active:scale-95 cursor-pointer shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#8BE600]" />
            <span>Manage Subscribers</span>
          </Link>
        )}
      </div>

      {/* Tabs navigation bar */}
      <div className="border-b border-slate-200">
        <nav className="flex space-x-8" aria-label="Tabs">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <Link
                key={tab.name}
                href={tab.href}
                className={`py-3 px-1 border-b-2 font-bold text-xs sm:text-sm flex items-center gap-2 transition-all ${
                  tab.isActive
                    ? 'border-[#0B0B0B] text-[#0B0B0B]'
                    : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                }`}
              >
                <Icon className={`w-4 h-4 ${tab.isActive ? 'text-[#0B0B0B]' : 'text-slate-400'}`} />
                <span>{tab.name}</span>
                {tab.name === 'Analytics' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8BE600]" />
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
