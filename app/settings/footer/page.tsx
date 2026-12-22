'use client';

import React from 'react';
import { APP_NAME } from '@/lib/config/app';
import { formatSenderAddress } from '@/lib/email/render';
import { SaveBar, SettingsInput, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card, Field, INPUT_CLASS } from '../_components/ui';

export default function FooterSettingsPage() {
  const { form, errors, update, save } = useSettings();
  const footer = formatSenderAddress(form.companyName, form.companyAddress);

  return (
    <>
      <PageIntro slug="footer" />
      <form onSubmit={save} noValidate>
        <Card description="It is added below the unsubscribe link. Campaigns cannot be sent without one.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field id="settings-companyName" label="Company name" error={errors.companyName}>
              <SettingsInput field="companyName" placeholder={APP_NAME} />
            </Field>
            <Field
              id="settings-companyAddress"
              label="Postal address"
              hint="Street, city, postal code and country."
              error={errors.companyAddress}
            >
              <textarea
                id="settings-companyAddress"
                rows={3}
                value={form.companyAddress}
                onChange={(e) => update('companyAddress', e.target.value)}
                placeholder={'123 Example Street\nCity 000000, Country'}
                className={`${INPUT_CLASS} resize-y ${errors.companyAddress ? 'border-rose-300' : 'border-stone-200'}`}
              />
            </Field>
          </div>

          <div className="mt-5 rounded-2xl border border-dashed border-stone-200 bg-stone-50/60 p-4 text-center">
            <p className="text-[11px] font-medium text-stone-400 mb-2">Footer preview</p>
            <p className="text-xs text-stone-500">You are receiving this email because you subscribed to our list.</p>
            <p className="text-xs text-stone-600 underline mt-1">Unsubscribe</p>
            <p className={`text-xs mt-2 break-words ${footer ? 'text-stone-500' : 'text-amber-700'}`}>
              {footer || 'No postal address yet'}
            </p>
          </div>
        </Card>
      </form>
      <SaveBar always />
    </>
  );
}
