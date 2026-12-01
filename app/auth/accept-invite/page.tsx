'use client';

import React, { useActionState, useEffect, useState, use } from 'react';
import Link from 'next/link';
import { acceptInviteAction } from './actions';
import {
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  User,
  Mail,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Users,
} from 'lucide-react';

interface InvitationInfo {
  email: string;
  name: string | null;
  role: string;
  roleName: string;
  roleDesc: string;
  inviterEmail: string;
  expiresAt: string;
}

export default function AcceptInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const resolvedParams = use(searchParams);
  const token = resolvedParams.token || '';

  const [invitation, setInvitation] = useState<InvitationInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [state, formAction, isPending] = useActionState(acceptInviteAction, null);

  useEffect(() => {
    if (!token) {
      setVerifyError('No invitation token was provided. Please check your invitation email.');
      setLoading(false);
      return;
    }

    const verify = async () => {
      try {
        const res = await fetch(`/api/team/invite/verify?token=${encodeURIComponent(token)}`);
        const json = await res.json();
        if (json.success && json.data) {
          setInvitation(json.data);
        } else {
          setVerifyError(json.error || 'This invitation is invalid or has expired.');
        }
      } catch (err: any) {
        setVerifyError('Failed to verify invitation. Please check your internet connection.');
      } finally {
        setLoading(false);
      }
    };

    verify();
  }, [token]);

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 sm:p-6 lg:p-8 bg-[#F7F7F2] relative overflow-hidden">
      {/* Background ambient accents */}
      <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-[#8BE600]/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full bg-[#8BE600]/15 blur-[140px] pointer-events-none" />

      <div className="relative w-full max-w-md">
        <div className="bg-white border border-[#E5E5DF] rounded-3xl p-8 sm:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.06)] relative z-10">
          {/* Logo Header */}
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center mb-4">
              <img
                src="/logo.png"
                alt="AI Growth Skool"
                className="h-16 w-auto object-contain"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#8BE600]/15 text-[#1B3600] border border-[#8BE600]/30 mb-2">
              <Users className="w-3.5 h-3.5 text-[#1B3600]" />
              Team Invitation
            </div>

            <h1 className="text-2xl font-black tracking-tight text-[#111111]">
              Accept Team Invitation
            </h1>
          </div>

          {/* Loading State */}
          {loading && (
            <div className="py-12 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-[#1B3600]" />
              <p className="text-xs font-semibold text-slate-500">Verifying your invitation...</p>
            </div>
          )}

          {/* Verification Error State */}
          {!loading && verifyError && (
            <div className="space-y-6 text-center py-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                <AlertCircle className="w-7 h-7" />
              </div>

              <div>
                <h2 className="text-base font-bold text-slate-900 mb-2">
                  Invitation Unavailable
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed font-medium">
                  {verifyError}
                </p>
              </div>

              <div className="pt-2">
                <Link
                  href="/auth/sign-in"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#8BE600] hover:bg-[#7cd400] text-[#0B0B0B] font-bold text-xs shadow-xs transition-all"
                >
                  <span>Go to Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          )}

          {/* Valid Invitation Form */}
          {!loading && !verifyError && invitation && (
            <div className="space-y-6">
              {/* Role preview box */}
              <div className="p-4 rounded-2xl bg-[#F7F7F2] border border-[#E5E5DF] text-left">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Role Assigned
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#8BE600]/25 text-[#1B3600]">
                    {invitation.roleName}
                  </span>
                </div>
                <p className="text-xs text-slate-700 font-medium">
                  {invitation.roleDesc}
                </p>
                <div className="mt-2 pt-2 border-t border-[#E5E5DF] text-[11px] text-slate-500">
                  Invited by: <strong className="text-slate-800">{invitation.inviterEmail}</strong>
                </div>
              </div>

              {/* Server Action Error */}
              {state?.error && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                  <span className="font-medium">{state.error}</span>
                </div>
              )}

              <form action={formAction} className="space-y-4">
                <input type="hidden" name="token" value={token} />

                {/* Pre-filled Email (Read-only) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Your Work Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="email"
                      value={invitation.email}
                      disabled
                      className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#E5E5DF] bg-slate-100/70 text-slate-700 text-xs cursor-not-allowed font-medium"
                    />
                  </div>
                </div>

                {/* Full Name */}
                <div>
                  <label
                    htmlFor="name"
                    className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                  >
                    Your Full Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="name"
                      name="name"
                      type="text"
                      required
                      defaultValue={invitation.name || ''}
                      placeholder="Jane Doe"
                      className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#E5E5DF] bg-[#FDFDFB] text-slate-900 placeholder:text-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#8BE600] focus:border-transparent transition-all"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label
                    htmlFor="password"
                    className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                  >
                    Choose Password (min. 10 characters)
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      autoComplete="new-password"
                      placeholder="••••••••••••"
                      className="w-full pl-10 pr-10 py-2.5 rounded-2xl border border-[#E5E5DF] bg-[#FDFDFB] text-slate-900 placeholder:text-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#8BE600] focus:border-transparent transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Confirm Password */}
                <div>
                  <label
                    htmlFor="confirmPassword"
                    className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      id="confirmPassword"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      autoComplete="new-password"
                      placeholder="••••••••••••"
                      className="w-full pl-10 pr-10 py-2.5 rounded-2xl border border-[#E5E5DF] bg-[#FDFDFB] text-slate-900 placeholder:text-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#8BE600] focus:border-transparent transition-all"
                    />
                  </div>
                </div>

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={isPending}
                  className="w-full mt-2 flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#8BE600] hover:bg-[#7cd400] text-[#0B0B0B] font-bold text-xs shadow-xs hover:shadow-md transition-all group disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#0B0B0B]" />
                      <span>Activating your account...</span>
                    </>
                  ) : (
                    <>
                      <span>Join Team & Enter Dashboard</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </>
                  )}
                </button>
              </form>

              <div className="pt-4 border-t border-[#E5E5DF] text-center">
                <p className="text-xs text-slate-500 font-medium">
                  Already have an account?{' '}
                  <Link
                    href="/auth/sign-in"
                    className="font-bold text-slate-900 hover:text-[#528a00] underline underline-offset-4"
                  >
                    Sign in here
                  </Link>
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="text-center mt-6 text-[11px] font-medium text-slate-400">
          <span>&copy; {new Date().getFullYear()} {process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit'}. All rights reserved.</span>
        </div>
      </div>
    </div>
  );
}
