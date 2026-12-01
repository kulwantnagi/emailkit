'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';

interface FilterSelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The "no filter" value. When the select holds anything else it shows as active. */
  emptyValue?: string;
  children: React.ReactNode;
}

/** A native select styled for filter bars: even width, a spaced chevron, and an active state. */
export function FilterSelect({ label, value, onChange, emptyValue = 'ALL', className = '', children, ...rest }: FilterSelectProps) {
  const active = value !== emptyValue;
  return (
    <div className={`relative min-w-0 ${className}`}>
      <select
        {...rest}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full h-10 appearance-none truncate rounded-xl border pl-3.5 pr-10 text-xs font-semibold shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4d7f00]/40 ${
          active
            ? 'border-[#8BE600] bg-[#8BE600]/10 text-[#111111]'
            : 'border-[#E5E5DF] bg-white text-slate-700 hover:border-slate-300'
        }`}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${active ? 'text-[#3d6b00]' : 'text-slate-400'}`}
      />
    </div>
  );
}
