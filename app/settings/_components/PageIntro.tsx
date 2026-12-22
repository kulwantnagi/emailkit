'use client';

import React from 'react';
import { SETTINGS_PAGES } from './pages';

/** The heading of a settings subpage: its name and one line on what it is for. */
export function PageIntro({ slug, children }: { slug: string; children?: React.ReactNode }) {
  const page = SETTINGS_PAGES.find((item) => item.slug === slug);
  if (!page) return null;
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h1 className="text-xl font-medium text-stone-900">{page.label}</h1>
        <p className="text-sm text-stone-500 mt-1">{page.description}</p>
      </div>
      {children}
    </div>
  );
}
