'use client';

import React from 'react';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { SaveBar, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card } from '../_components/ui';

const TOGGLES = [
  {
    field: 'trackOpens',
    title: 'Track email opens',
    detail: 'Adds an invisible image to each email. Open rates, engagement stars and cold-subscriber pruning rely on it.',
  },
  {
    field: 'trackClicks',
    title: 'Track link clicks',
    detail: 'Routes links through this app so you can see who clicked. Unsubscribe links are never rerouted.',
  },
] as const;

export default function TrackingSettingsPage() {
  const { form, update } = useSettings();

  return (
    <>
      <PageIntro slug="tracking" />
      <Card>
        <div className="divide-y divide-stone-100">
          {TOGGLES.map((toggle) => (
            <label key={toggle.field} className="flex items-start justify-between gap-4 cursor-pointer py-4 first:pt-0 last:pb-0">
              <span>
                <span className="block text-sm font-medium text-stone-900">{toggle.title}</span>
                <span className="block text-xs text-stone-500 mt-0.5 leading-relaxed">{toggle.detail}</span>
              </span>
              <Switch checked={form[toggle.field]} onCheckedChange={(next) => update(toggle.field, next)} className="shrink-0 mt-0.5">
                <SwitchThumb />
              </Switch>
            </label>
          ))}
        </div>
      </Card>
      <SaveBar always />
    </>
  );
}
