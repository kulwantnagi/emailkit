import React from 'react';
import Link from 'next/link';
import { Home, ArrowLeft, FileQuestion } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[80vh] w-full flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E9E4DD] p-8  text-center relative overflow-hidden">
        <div className="w-14 h-14 rounded-2xl bg-[#E9F4EC] text-[#1A1A1A] flex items-center justify-center mx-auto mb-4 border border-[#CFE5D5]">
          <FileQuestion className="w-7 h-7 text-[#1A1A1A]" />
        </div>

        <span className="inline-block px-3 py-1 rounded-full text-[10px] font-medium  bg-stone-100 text-stone-600 mb-3 border border-stone-200">
          Error 404
        </span>

        <h2 className="text-2xl font-medium tracking-[-0.02em] text-[#1A1A1A] tracking-tight mb-2">
          Page Not Found
        </h2>

        <p className="text-xs sm:text-sm text-stone-600 mb-6 leading-relaxed">
          The requested page could not be found or has been moved.
        </p>

        <div className="flex items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium text-xs bg-[#1A1A1A] text-white hover:bg-black  transition-all "
          >
            <Home className="w-3.5 h-3.5" />
            <span>Go to Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
