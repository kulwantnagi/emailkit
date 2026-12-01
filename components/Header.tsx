'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Send, Zap, UserPlus, Menu, LogOut, Loader2 } from 'lucide-react';
import { useNavState } from './navigation/NavStateContext';
import { authClient } from '@/lib/auth/client';

export function Header({ title, subtitle }: { title?: string; subtitle?: string }) {
  const pathname = usePathname();
  const { toggleMobile } = useNavState();
  const isContacts = pathname === '/contacts';
  const { data: session } = authClient.useSession();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleSignOut = async () => {
    try {
      setIsLoggingOut(true);
      await authClient.signOut({
        fetchOptions: {
          onSuccess: () => {
            window.location.href = '/auth/sign-in';
          },
        },
      });
    } catch {
      window.location.href = '/auth/sign-in';
    }
  };


  return (
    <header className="h-16 bg-white/80 backdrop-blur-md border-b border-[#E5E5DF] px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30 shadow-xs">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {/* Mobile Hamburger Menu Toggle */}
        <button
          type="button"
          onClick={toggleMobile}
          className="lg:hidden p-2 -ml-1 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
          aria-label="Open mobile navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <h1 className="text-sm sm:text-base font-extrabold text-[#111111] tracking-tight truncate max-w-[180px] xs:max-w-[260px] sm:max-w-none">
            {title || 'Dashboard'}
          </h1>
          {subtitle && (
            <p className="text-[10px] sm:text-[11px] font-medium text-[#73736C] truncate max-w-[200px] xs:max-w-[280px] sm:max-w-none hidden xs:block">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {!isContacts && (
          <Link
            href="/contacts"
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#111111] bg-[#F7F7F2] hover:bg-[#EBEBE5] border border-[#E5E5DF] rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-3.5 h-3.5 text-[#73736C] shrink-0" />
            <span className="whitespace-nowrap">Add Subscriber</span>
          </Link>
        )}
        <Link
          href="/automations"
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#111111] bg-[#F7F7F2] hover:bg-[#EBEBE5] border border-[#E5E5DF] rounded-xl transition-colors whitespace-nowrap shrink-0"
        >
          <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <span className="whitespace-nowrap">Automations</span>
        </Link>
        <Link
          href="/campaigns/create"
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 text-xs font-bold text-[#0B0B0B] bg-[#8BE600] hover:bg-[#7cd300] rounded-xl shadow-xs transition-all active:scale-95 whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden xs:inline whitespace-nowrap">New Campaign</span>
          <span className="xs:hidden whitespace-nowrap">New</span>
        </Link>

        {session?.user && (
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden md:inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-[#8BE600]/15 text-[#1B3600] border border-[#8BE600]/30 whitespace-nowrap shrink-0">
              {(session.user as any).role === 'super_admin' ? 'Super Admin' : ((session.user as any).role || 'Member')}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={isLoggingOut}
              title={`Logged in as ${session.user.email} - Click to Logout`}
              aria-label="Logout"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600 bg-[#F7F7F2] hover:bg-rose-50 border border-[#E5E5DF] hover:border-rose-200 rounded-xl transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isLoggingOut ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600 shrink-0" />
              ) : (
                <LogOut className="w-3.5 h-3.5 text-slate-400 hover:text-rose-600 shrink-0" />
              )}
              <span className="hidden sm:inline whitespace-nowrap">Logout</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
