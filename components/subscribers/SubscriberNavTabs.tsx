'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Users, Layers, Tag as TagIcon, BarChart3 } from 'lucide-react';

interface SubscriberNavTabsProps {
  onAddSubscriber?: () => void;
  totalSubscribers?: number;
}

/* `onAddSubscriber` is kept for callers; each page shows its own create button. */
export function SubscriberNavTabs({ totalSubscribers }: SubscriberNavTabsProps) {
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
    <div>
      {/* Tabs navigation bar */}
      <div className="border-b border-stone-200">
        <nav className="flex space-x-8" aria-label="Tabs">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <Link
                key={tab.name}
                href={tab.href}
                className={`py-3 px-1 border-b-2 font-medium text-xs sm:text-sm flex items-center gap-2 transition-all ${
                  tab.isActive
                    ? 'border-[#1A1A1A] text-[#1A1A1A]'
                    : 'border-transparent text-stone-500 hover:text-stone-800 hover:border-stone-300'
                }`}
              >
                <Icon className={`w-4 h-4 ${tab.isActive ? 'text-[#1A1A1A]' : 'text-stone-400'}`} />
                <span>{tab.name}</span>
                {tab.name === 'Subscribers' && typeof totalSubscribers === 'number' && (
                  <span className="rounded-md bg-[#F2EEEA] px-1.5 py-0.5 text-[11px] font-medium text-[#6E6A64]">
                    {totalSubscribers.toLocaleString()}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
