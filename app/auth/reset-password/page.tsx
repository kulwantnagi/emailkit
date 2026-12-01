'use client';

import React, { Suspense, useActionState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { resetPassword } from './actions';
import { MIN_PASSWORD_LENGTH } from '@/lib/auth/password-rules';

const INPUT =
  'w-full px-3.5 py-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600] focus:bg-white';

function ResetForm() {
  const token = useSearchParams().get('token') || '';
  const [state, formAction, isPending] = useActionState(resetPassword, null);

  if (state?.done) {
    return (
      <>
        <div role="status" className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{state.message}</span>
        </div>
        <Link
          href="/auth/sign-in"
          className="mt-5 w-full flex items-center justify-center rounded-xl bg-[#111111] hover:bg-slate-800 px-5 py-3 text-sm font-bold text-white transition-colors"
        >
          Go to sign in
        </Link>
      </>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state?.message && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{state.message}</span>
        </div>
      )}
      <div>
        <label htmlFor="password" className="block text-xs font-bold text-slate-700 mb-1.5">
          New password
        </label>
        <input id="password" name="password" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={INPUT} />
        <p className="mt-1.5 text-xs text-slate-500">At least {MIN_PASSWORD_LENGTH} characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="block text-xs font-bold text-slate-700 mb-1.5">
          Repeat new password
        </label>
        <input id="confirm" name="confirm" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={INPUT} />
      </div>
      <button
        type="submit"
        disabled={isPending || !token}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#8BE600] hover:bg-[#7cd300] px-5 py-3 text-sm font-bold text-[#0B0B0B] transition-colors disabled:opacity-60"
      >
        {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
        Change password
      </button>
      {!token && (
        <p className="text-xs text-rose-700 text-center">
          This page needs the link from your reset email.{' '}
          <Link href="/auth/forgot-password" className="underline font-semibold">
            Request a new one
          </Link>
        </p>
      )}
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-[#F7F7F2] relative overflow-hidden">
      <div className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full bg-[#8BE600]/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-[#8BE600]/15 blur-[140px] pointer-events-none" />
      <div className="relative w-full max-w-md bg-white border border-[#E5E5DF] rounded-3xl p-8 sm:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.06)]">
        <div className="text-center mb-7">
          <img src="/logo.png" alt="AI Growth Skool" className="h-14 w-auto object-contain mx-auto mb-5" />
          <h1 className="text-2xl font-black tracking-tight text-[#111111]">Choose a new password</h1>
        </div>
        <Suspense fallback={<Loader2 className="w-6 h-6 animate-spin text-slate-400 mx-auto" />}>
          <ResetForm />
        </Suspense>
      </div>
    </div>
  );
}
