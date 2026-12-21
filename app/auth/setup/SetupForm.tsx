'use client';

import { useActionState, useState } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, KeyRound, Loader2, Lock, Mail, User } from 'lucide-react';
import { setupOwnerAction } from './actions';

const input =
  'w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#E9E4DD] bg-[#FDFDFB] text-stone-900 placeholder:text-stone-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-transparent transition-all';
const icon = 'absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400';
const label = 'block text-xs font-medium text-stone-700 mb-1.5';

export function SetupForm() {
  const [state, formAction, isPending] = useActionState(setupOwnerAction, null);
  const [show, setShow] = useState(false);

  return (
    <form action={formAction} className="space-y-4">
      {state?.error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
          <span className="font-medium">{state.error}</span>
        </div>
      )}

      <div>
        <label htmlFor="email" className={label}>Owner email</label>
        <div className="relative">
          <Mail className={icon} />
          <input id="email" name="email" type="email" required autoComplete="email" className={input} />
        </div>
      </div>

      <div>
        <label htmlFor="name" className={label}>Your name</label>
        <div className="relative">
          <User className={icon} />
          <input id="name" name="name" type="text" autoComplete="name" className={input} />
        </div>
      </div>

      <div>
        <label htmlFor="setupKey" className={label}>Setup key (CRON_SECRET)</label>
        <div className="relative">
          <KeyRound className={icon} />
          <input id="setupKey" name="setupKey" type="password" required autoComplete="off" className={input} />
        </div>
      </div>

      <div>
        <label htmlFor="password" className={label}>Password (min. 10 characters, upper, lower, number, symbol)</label>
        <div className="relative">
          <Lock className={icon} />
          <input
            id="password"
            name="password"
            type={show ? 'text' : 'password'}
            required
            minLength={10}
            autoComplete="new-password"
            className={`${input} pr-10`}
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
            tabIndex={-1}
            aria-label={show ? 'Hide password' : 'Show password'}
          >
            {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div>
        <label htmlFor="confirmPassword" className={label}>Confirm password</label>
        <div className="relative">
          <Lock className={icon} />
          <input
            id="confirmPassword"
            name="confirmPassword"
            type={show ? 'text' : 'password'}
            required
            minLength={10}
            autoComplete="new-password"
            className={input}
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="w-full mt-2 flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#1A1A1A] hover:bg-black text-white font-medium text-xs transition-all group disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {isPending ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Creating the owner account...</span>
          </>
        ) : (
          <>
            <span>Create owner account</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </>
        )}
      </button>
    </form>
  );
}
