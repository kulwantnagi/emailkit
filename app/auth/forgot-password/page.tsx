'use client';

import React, { useActionState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, AlertCircle, Loader2, Mail } from 'lucide-react';
import { requestPasswordReset } from './actions';

export default function ForgotPasswordPage() {
  const [state, formAction, isPending] = useActionState(requestPasswordReset, null);

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-[#F7F7F2] relative overflow-hidden">
      <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full bg-[#8BE600]/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-[#8BE600]/15 blur-[140px] pointer-events-none" />

      <div className="relative w-full max-w-md bg-white border border-[#E5E5DF] rounded-3xl p-8 sm:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.06)]">
        <div className="text-center mb-7">
          <img src="/logo.png" alt="AI Growth Skool" className="h-14 w-auto object-contain mx-auto mb-5" />
          <h1 className="text-2xl font-black tracking-tight text-[#111111]">Forgot your password?</h1>
          <p className="text-sm text-slate-500 mt-2">Enter your email and we&rsquo;ll send you a link to choose a new one.</p>
        </div>

        {state?.done ? (
          <div role="status" className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{state.message}</span>
          </div>
        ) : (
          <form action={formAction} className="space-y-4">
            {state?.message && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{state.message}</span>
              </div>
            )}
            <div>
              <label htmlFor="email" className="block text-xs font-bold text-slate-700 mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-3.5 py-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600] focus:bg-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#8BE600] hover:bg-[#7cd300] px-5 py-3 text-sm font-bold text-[#0B0B0B] transition-colors disabled:opacity-60"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Send reset link
            </button>
          </form>
        )}

        <Link
          href="/auth/sign-in"
          className="mt-6 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#111111]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
