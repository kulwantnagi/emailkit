'use client';

import React from 'react';
import { AlertCircle } from 'lucide-react';

export const INPUT_CLASS =
  'w-full px-3.5 py-2.5 text-sm bg-stone-50 border rounded-xl text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#1A1A1A]/15 focus:border-[#1A1A1A] focus:bg-white';

export const SECONDARY_BUTTON =
  'inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-stone-800 bg-[#F7F5F2] hover:bg-white border border-[#E9E4DD] rounded-xl transition-colors disabled:opacity-50 shrink-0';

/** A card on a settings page. Pages already name their topic, so cards carry only a short title. */
export function Card({
  title,
  description,
  children,
}: {
  title?: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white p-5 sm:p-6 rounded-2xl border border-[#E9E4DD]">
      {(title || description) && (
        <div className="mb-5">
          {title && <h2 className="font-medium text-[15px] text-stone-900">{title}</h2>}
          {description && <p className="text-xs text-stone-500 mt-1 leading-relaxed">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({
  id,
  label,
  required,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-stone-700 mb-1.5">
        {label}
        {required ? (
          <span className="text-rose-600"> *</span>
        ) : (
          <span className="font-medium text-stone-400"> (optional)</span>
        )}
      </label>
      {children}
      {error ? (
        <p className="mt-1.5 text-xs text-rose-600 flex items-center gap-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-stone-500 leading-relaxed">{hint}</p>
      ) : null}
    </div>
  );
}
