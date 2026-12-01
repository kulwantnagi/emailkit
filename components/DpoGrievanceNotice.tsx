import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { PRIVACY_EMAIL } from '@/lib/config/app';

/**
 * Statutory Grievance Redressal and Data Protection Officer (DPO) Notice
 * Mandated under Sections 8(6) & 11 of the Digital Personal Data Protection Act, 2023 (DPDPA).
 */
export function DpoGrievanceNotice() {
  return (
    <div className="mt-5 p-4 rounded-2xl bg-white/70 border border-[#E5E5DF] text-left text-xs text-slate-600 shadow-xs">
      <div className="flex items-center gap-2 mb-2 font-bold text-slate-800">
        <ShieldCheck className="w-4 h-4 text-[#528a00]" />
        <span>Data Privacy & Grievance Redressal Notice</span>
      </div>
      <p className="leading-relaxed mb-2 text-[11px] text-slate-500">
        Under the Digital Personal Data Protection Act, 2023 (DPDPA), you have the statutory right to withdraw consent, request summary or erasure of your personal data, and have any privacy grievances redressed.
      </p>
      <div className="pt-2 border-t border-[#E5E5DF]/70 text-[11px] space-y-0.5">
        <div>
          <span className="font-semibold text-slate-700">Data Protection & Grievance Officer:</span> Privacy Team
        </div>
        <div>
          <span className="font-semibold text-slate-700">Email:</span>{' '}
          <a
            href={`mailto:${PRIVACY_EMAIL}?subject=DPDPA%20Data%20Privacy%20%2F%20Grievance%20Request`}
            className="text-slate-900 underline underline-offset-2 hover:text-[#528a00] font-medium"
          >
            {PRIVACY_EMAIL}
          </a>
        </div>
        <div className="text-[10px] text-slate-400 mt-1">
          Grievances are acknowledged within 24 hours and addressed within statutory timelines.
        </div>
      </div>
    </div>
  );
}
