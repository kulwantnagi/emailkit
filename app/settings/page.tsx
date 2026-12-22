'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, ChevronRight, Circle } from 'lucide-react';
import { useSettings } from './_components/SettingsContext';
import { CHECKLIST_PAGE, LEGACY_HASH_PAGE, SETTINGS_GROUPS, settingsHref } from './_components/pages';

export default function SettingsOverviewPage() {
  const router = useRouter();
  const { checklist, legacyProvider } = useSettings();

  // Links to the old single page (/settings#sending) land on the matching subpage.
  useEffect(() => {
    const slug = LEGACY_HASH_PAGE[window.location.hash.replace('#', '')];
    if (slug) router.replace(settingsHref(slug));
  }, [router]);

  const doneCount = checklist.filter((item) => item.done).length;
  const allDone = doneCount === checklist.length;

  return (
    <>
      <section className="bg-white border border-[#E9E4DD] p-5 sm:p-6 rounded-2xl">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="font-medium text-base text-stone-900">{allDone ? 'Ready to send' : 'Finish setting up'}</h1>
            <p className="text-xs text-stone-500 mt-0.5">Based on your saved settings.</p>
          </div>
          <span className="text-xs font-medium px-3 py-1 rounded-full bg-[#1A1A1A] text-white shrink-0">
            {doneCount} of {checklist.length} done
          </span>
        </div>
        <ul className="mt-4 divide-y divide-stone-100">
          {checklist.map((item) => (
            <li key={item.key}>
              <Link
                href={settingsHref(CHECKLIST_PAGE[item.key] ?? '')}
                className="flex items-center gap-3 py-3 group"
              >
                {item.done ? (
                  <CheckCircle2 className="w-[18px] h-[18px] text-[#1F7A43] shrink-0" />
                ) : item.required ? (
                  <AlertTriangle className="w-[18px] h-[18px] text-amber-600 shrink-0" />
                ) : (
                  <Circle className="w-[18px] h-[18px] text-stone-400 shrink-0" />
                )}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-stone-900">{item.label}</span>
                  <span className="block text-xs text-stone-500">
                    {item.done ? item.detail : item.required ? 'Required to send email' : item.detail}
                  </span>
                </span>
                <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-500 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {legacyProvider && (
        <div className="p-4 rounded-2xl text-sm bg-amber-50 text-amber-900 border border-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Email is currently sent through <strong>{legacyProvider}</strong>, which can no longer be edited here. It keeps
            working until you choose a provider in{' '}
            <Link href={settingsHref('delivery')} className="underline underline-offset-2">
              Delivery provider
            </Link>{' '}
            and save.
          </span>
        </div>
      )}

      {/* On desktop the side menu already lists these; phones get the full list here. */}
      {SETTINGS_GROUPS.map((group) => (
        <section key={group.label} className="lg:hidden">
          <h2 className="px-1 mb-2 text-[11px] font-medium uppercase tracking-wide text-stone-400">{group.label}</h2>
          <div className="bg-white border border-[#E9E4DD] rounded-2xl divide-y divide-stone-100 overflow-hidden">
            {group.pages.map((page) => (
              <Link
                key={page.slug}
                href={settingsHref(page.slug)}
                className="flex items-center gap-3.5 px-5 py-4 hover:bg-stone-50 transition-colors group"
              >
                <span className="w-9 h-9 rounded-xl bg-[#F7F5F2] border border-[#E9E4DD] flex items-center justify-center text-stone-600 shrink-0">
                  <page.icon className="w-4 h-4" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium text-stone-900">{page.label}</span>
                  <span className="block text-xs text-stone-500 mt-0.5">{page.description}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-500 shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
