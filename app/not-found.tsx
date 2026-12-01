import React from 'react';
import Link from 'next/link';
import { Home, ArrowLeft, FileQuestion } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[80vh] w-full flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#E5E5DF] p-8 shadow-xs text-center relative overflow-hidden">
        <div className="w-14 h-14 rounded-2xl bg-[#8BE600]/15 text-[#111111] flex items-center justify-center mx-auto mb-4 border border-[#8BE600]/30">
          <FileQuestion className="w-7 h-7 text-[#111111]" />
        </div>

        <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 mb-3 border border-slate-200">
          Error 404
        </span>

        <h2 className="text-2xl font-black text-slate-900 tracking-tight mb-2">
          Page Not Found
        </h2>

        <p className="text-xs sm:text-sm text-slate-600 mb-6 leading-relaxed">
          The requested page could not be found or has been moved.
        </p>

        <div className="flex items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-xs transition-all active:scale-95"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Go to Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
