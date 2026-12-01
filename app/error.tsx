'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, Home, ShieldAlert } from 'lucide-react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log the error to client console and telemetry
    console.error('Captured server-side / rendering exception:', error);
  }, [error]);

  return (
    <div className="min-h-[80vh] w-full flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg bg-white rounded-3xl border border-[#E5E5DF] p-6 sm:p-8 shadow-xs text-center relative overflow-hidden">
        {/* Ambient subtle lime glow */}
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-[#8BE600]/15 rounded-full blur-2xl pointer-events-none" />

        <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4 border border-amber-200/60 shadow-2xs">
          <AlertTriangle className="w-7 h-7" />
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200 mb-3">
          <ShieldAlert className="w-3.5 h-3.5 text-slate-500" />
          <span>Application Notice</span>
        </div>

        <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight mb-2">
          Something went wrong
        </h2>

        <p className="text-xs sm:text-sm text-slate-600 mb-6 leading-relaxed max-w-sm mx-auto">
          A temporary issue occurred while rendering this page. Our platform has preserved your session and data.
        </p>

        {error?.digest && (
          <div className="mb-6 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-500 font-mono">
            Error Reference ID: <span className="font-semibold text-slate-700">{error.digest}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-xs transition-all active:scale-95 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>

          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition-all active:scale-95"
          >
            <Home className="w-3.5 h-3.5 text-slate-600" />
            <span>Return to Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
