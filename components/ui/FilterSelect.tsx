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
        className={`w-full h-10 appearance-none truncate rounded-xl border pl-3.5 pr-10 text-xs font-semibold  transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1F7A43]/40 ${
          active
            ? 'border-[#1A1A1A] bg-[#E9F4EC] text-[#1A1A1A]'
            : 'border-[#E9E4DD] bg-white text-stone-700 hover:border-stone-300'
        }`}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className={`pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${active ? 'text-[#1F7A43]' : 'text-stone-400'}`}
      />
    </div>
  );
}
