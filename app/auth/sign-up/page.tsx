'use client';

import React, { useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldAlert, ArrowRight, Lock, KeyRound, Mail } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';

export default function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; invite?: string }>;
}) {
  const resolvedParams = use(searchParams);
  const router = useRouter();
  const tokenParam = resolvedParams.token || resolvedParams.invite;

  // If a token was provided in the query params, immediately route to accept-invite
  if (tokenParam) {
    router.replace(`/auth/accept-invite?token=${encodeURIComponent(tokenParam)}`);
    return null;
  }

  const [inputToken, setInputToken] = useState('');

  const handleTokenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputToken.trim()) {
      router.push(`/auth/accept-invite?token=${encodeURIComponent(inputToken.trim())}`);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-[#F7F5F2] relative overflow-hidden">
      {/* Ambient background glows */}
      <div className="hidden absolute top-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-rose-500/5 blur-[120px] pointer-events-none" />
      <div className="hidden absolute bottom-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full bg-[#E9F4EC] blur-[140px] pointer-events-none" />

      <div className="relative w-full max-w-md">
        <div className="bg-white border border-[#E9E4DD] rounded-2xl p-8 sm:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.06)] relative z-10 text-center">
          {/* Brand Header */}
          <div className="flex items-center justify-center mb-6">
            <BrandLogo />
          </div>

          {/* Access Restricted Badge */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium  bg-rose-50 text-rose-700 border border-rose-200 mb-4">
            <Lock className="w-3.5 h-3.5 text-rose-600" />
            Invite-Only Platform
          </div>

          <h1 className="text-2xl font-medium tracking-[-0.02em] tracking-tight text-[#1A1A1A] mb-2">
            Registration is Closed
          </h1>

          <p className="text-xs text-stone-600 leading-relaxed font-medium mb-6">
            Public account creation is not available. Only the <strong>Super Admin</strong> can invite team members to this platform.
          </p>

          <div className="p-4 rounded-2xl bg-[#F7F5F2] border border-[#E9E4DD] text-left mb-6">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-medium text-stone-800 mb-1">
                  Are you a team member?
                </p>
                <p className="text-[11px] text-stone-500 leading-normal">
                  Ask your Super Admin to send an invitation to your work email. You will receive a direct access link to set up your account.
                </p>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-stone-500 mb-4">
            Setting up a new install?{' '}
            <Link href="/auth/setup" className="font-medium text-stone-800 underline underline-offset-2">
              Create the owner account
            </Link>
          </p>

          {/* Return to Sign In */}
          <Link
            href="/auth/sign-in"
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#1A1A1A] hover:bg-black text-white font-medium text-xs   transition-all group"
          >
            <span>Sign In to Your Account</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </Link>

          {/* Manual Token Entry helper */}
          <div className="mt-8 pt-6 border-t border-[#E9E4DD]">
            <p className="text-[11px] font-medium  text-stone-400 mb-3">
              Have an invitation code?
            </p>
            <form onSubmit={handleTokenSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400" />
                <input
                  type="text"
                  value={inputToken}
                  onChange={(e) => setInputToken(e.target.value)}
                  placeholder="Paste invitation token"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E9E4DD] bg-[#FDFDFB] text-stone-900 placeholder:text-stone-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15"
                />
              </div>
              <button
                type="submit"
                disabled={!inputToken.trim()}
                className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-medium transition-colors shrink-0"
              >
                Accept
              </button>
            </form>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-6 text-[11px] font-medium text-stone-400">
          <span>&copy; {new Date().getFullYear()} {process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit'}. All rights reserved.</span>
        </div>
      </div>
    </div>
  );
}
