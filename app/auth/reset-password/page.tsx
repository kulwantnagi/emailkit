'use client';

import React, { Suspense, useActionState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { resetPassword } from './actions';
import { MIN_PASSWORD_LENGTH } from '@/lib/auth/password-rules';
import { BrandLogo } from '@/components/BrandLogo';

const INPUT =
  'w-full px-3.5 py-3 text-sm bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-[#1A1A1A] focus:bg-white';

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
          className="mt-5 w-full flex items-center justify-center rounded-xl bg-[#1A1A1A] hover:bg-stone-800 px-5 py-3 text-sm font-medium text-white transition-colors"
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
        <label htmlFor="password" className="block text-xs font-medium text-stone-700 mb-1.5">
          New password
        </label>
        <input id="password" name="password" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={INPUT} />
        <p className="mt-1.5 text-xs text-stone-500">At least {MIN_PASSWORD_LENGTH} characters.</p>
      </div>
      <div>
        <label htmlFor="confirm" className="block text-xs font-medium text-stone-700 mb-1.5">
          Repeat new password
        </label>
        <input id="confirm" name="confirm" type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" className={INPUT} />
      </div>
      <button
        type="submit"
        disabled={isPending || !token}
        className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#1A1A1A] hover:bg-black px-5 py-3 text-sm font-medium text-white transition-colors disabled:opacity-60"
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
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-[#F7F5F2] relative overflow-hidden">
      <div className="hidden absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full bg-[#E9F4EC] blur-[120px] pointer-events-none" />
      <div className="hidden absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-[#E9F4EC] blur-[140px] pointer-events-none" />
      <div className="relative w-full max-w-md bg-white border border-[#E9E4DD] rounded-2xl p-8 sm:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.06)]">
        <div className="text-center mb-7">
          <div className="mb-6 flex justify-center"><BrandLogo /></div>
          <h1 className="text-2xl font-medium tracking-[-0.02em] tracking-tight text-[#1A1A1A]">Choose a new password</h1>
        </div>
        <Suspense fallback={<Loader2 className="w-6 h-6 animate-spin text-stone-400 mx-auto" />}>
          <ResetForm />
        </Suspense>
      </div>
    </div>
  );
}
