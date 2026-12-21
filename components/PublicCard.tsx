import React from 'react';
import { DpoGrievanceNotice } from './DpoGrievanceNotice';
import { APP_DOMAIN, APP_NAME, APP_URL } from '@/lib/config/app';

/** The branded shell shared by pages subscribers see: unsubscribe, preferences, confirmation. */
export function PublicCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen w-full flex flex-col items-center px-4 py-10 sm:py-16 bg-[#F7F5F2] relative overflow-hidden">
      <div className="hidden absolute top-[-12%] left-[-10%] w-[480px] h-[480px] rounded-full bg-[#E9F4EC] blur-[120px] pointer-events-none" />
      <div className="hidden absolute bottom-[-12%] right-[-10%] w-[480px] h-[480px] rounded-full bg-[#E9F4EC] blur-[140px] pointer-events-none" />

      <div className="relative w-full max-w-lg">
        <div className="flex justify-center mb-7">
          <img src="/logo.png" alt={APP_NAME} className="h-12 w-auto object-contain" />
        </div>
        <div className="bg-white border border-[#E9E4DD] rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.06)] overflow-hidden">
          {children}
        </div>
        <DpoGrievanceNotice />
        <p className="mt-6 text-center text-xs text-stone-500">
          {APP_NAME} &middot;{' '}
          <a href={APP_URL} className="underline underline-offset-2 hover:text-[#1A1A1A]">
            {APP_DOMAIN}
          </a>
        </p>
      </div>
    </div>
  );
}
