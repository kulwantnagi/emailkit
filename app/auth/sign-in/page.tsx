'use client';

import React, { useActionState, useState } from 'react';
import Link from 'next/link';
import { signInWithEmail } from './actions';
import { authClient } from '@/lib/auth/client';
import { APP_DOMAIN, APP_NAME } from '@/lib/config/app';
import { Mail, Lock, Eye, EyeOff, ShieldCheck, ArrowRight, Loader2, AlertCircle } from 'lucide-react';

export default function SignInPage() {
  const [state, formAction, isPending] = useActionState(signInWithEmail, null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSocialLoading, setIsSocialLoading] = useState(false);
  const [socialError, setSocialError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    try {
      setIsSocialLoading(true);
      setSocialError(null);
      await authClient.signIn.social({
        provider: 'google',
        callbackURL: '/',
      });
    } catch (err: unknown) {
      setIsSocialLoading(false);
      setSocialError(err instanceof Error ? err.message : 'Google authentication failed. Please try again.');
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-[#F7F5F2] relative overflow-hidden">
      {/* Ambient background glows */}
      <div className="hidden absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full bg-[#E9F4EC] blur-[120px] pointer-events-none" />
      <div className="hidden absolute bottom-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-[#E9F4EC] blur-[140px] pointer-events-none" />

      <div className="relative w-full max-w-md">
        {/* Main Card */}
        <div className="bg-white border border-[#E9E4DD] rounded-2xl p-8 sm:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.06)] relative z-10">
          {/* Brand Header */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center mb-5">
              <img
                src="/logo.png"
                alt="AI Growth Skool"
                className="h-16 w-auto object-contain"
              />
            </div>
            
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium  bg-[#E9F4EC] text-[#1F7A43] border border-[#CFE5D5] mb-3">
              <ShieldCheck className="w-3.5 h-3.5 text-[#1F7A43]" />
              {APP_NAME} Platform
            </div>

            <h1 className="text-2xl font-medium tracking-[-0.02em] tracking-tight text-[#1A1A1A]">
              Sign in to platform
            </h1>
            <p className="text-xs text-stone-500 mt-1 font-medium">
              Enter your credentials to access {APP_NAME}
            </p>
          </div>

          {/* Social Sign-in Button */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isPending || isSocialLoading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-2xl border border-[#E9E4DD] bg-[#FDFDFB] hover:bg-white hover:border-stone-300 transition-all font-semibold text-xs text-[#1A1A1A]   group disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSocialLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-stone-600" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          {/* Divider */}
          <div className="relative my-6 text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E9E4DD]" />
            </div>
            <span className="relative bg-white px-3 text-[11px] font-medium text-stone-400 ">
              or email
            </span>
          </div>

          {/* Error Message Alert */}
          {(state?.error || socialError) && (
            <div className="mb-5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700 animate-in fade-in duration-200">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
              <span className="font-medium">{state?.error || socialError}</span>
            </div>
          )}

          {/* Email / Password Form */}
          <form action={formAction} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-medium text-stone-700  mb-1.5"
              >
                Work Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={`admin@${APP_DOMAIN}`}
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#E9E4DD] bg-[#FDFDFB] text-stone-900 placeholder:text-stone-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-transparent transition-all"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-xs font-medium text-stone-700 "
                >
                  Password
                </label>
                <Link href="/auth/forgot-password" className="text-xs font-semibold text-stone-600 hover:text-[#1A1A1A] underline underline-offset-2">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  className="w-full pl-10 pr-10 py-2.5 rounded-2xl border border-[#E9E4DD] bg-[#FDFDFB] text-stone-900 placeholder:text-stone-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-transparent transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isPending || isSocialLoading}
              className="w-full mt-2 flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#1A1A1A] hover:bg-black text-white font-medium text-xs   transition-all group disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                </>
              )}
            </button>
          </form>

          {/* Invitation Notice */}
          <div className="mt-6 pt-5 border-t border-[#E9E4DD] text-center">
            <p className="text-xs text-stone-500 font-medium">
              Registration is by invitation only.{' '}
              <span className="text-stone-700 font-semibold">
                Contact your Super Admin for team access.
              </span>
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-6 flex items-center justify-center gap-2 text-[11px] font-medium text-stone-400">
          <span>&copy; {new Date().getFullYear()} {APP_NAME}. All rights reserved.</span>
        </div>
      </div>
    </div>
  );
}
