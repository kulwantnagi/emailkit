'use client';

import React from 'react';
import { APP_NAME } from '@/lib/config/app';
import { SaveBar, SettingsInput, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card, Field, INPUT_CLASS } from '../_components/ui';

export default function SenderSettingsPage() {
  const { form, errors, update, save } = useSettings();
  // 0 means Automatic, which sends 40 a minute on providers other than SES.
  const perMinute = form.sendBatchSize > 0 ? form.sendBatchSize : 40;
  const hours = Math.max(1, Math.round(10000 / perMinute / 60));

  return (
    <>
      <PageIntro slug="sender" />
      <form onSubmit={save} noValidate className="space-y-6">
        <Card title="Sender identity" description="A campaign can use a different name and address for itself.">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field id="settings-fromName" label="From name" required error={errors.fromName}>
              <SettingsInput field="fromName" placeholder={APP_NAME} />
            </Field>
            <Field
              id="settings-fromEmail"
              label="From email"
              required
              hint="On a domain verified with your provider."
              error={errors.fromEmail}
            >
              <SettingsInput field="fromEmail" type="email" placeholder="newsletter@yourdomain.com" />
            </Field>
            <div className="sm:col-span-2">
              <Field
                id="settings-replyTo"
                label="Reply-to address"
                hint="Leave empty to get replies at the From email."
                error={errors.replyTo}
              >
                <SettingsInput field="replyTo" type="email" placeholder="support@yourdomain.com" />
              </Field>
            </div>
          </div>
        </Card>

        {form.provider !== 'SES' && (
          <Card title="Sending speed" description="Campaigns go out in batches, one a minute.">
            <div className="max-w-xs">
              <Field
                id="settings-sendBatchSize"
                label="Emails per minute"
                required
                hint={form.sendBatchSize === 0 ? 'Automatic (40 a minute). Enter a number to set your own.' : "40 suits most accounts. Use 8 on Cloudflare's free Workers plan."}
                error={errors.sendBatchSize}
              >
                <input
                  id="settings-sendBatchSize"
                  type="number"
                  min={0}
                  max={500}
                  value={form.sendBatchSize}
                  onChange={(e) => update('sendBatchSize', Number(e.target.value))}
                  className={`${INPUT_CLASS} ${errors.sendBatchSize ? 'border-rose-300' : 'border-stone-200'}`}
                />
              </Field>
            </div>
            <p className="mt-3 text-xs text-stone-500">
              A list of 10,000 takes about{' '}
              <strong className="text-stone-700">
                {hours ?? '…'} hour{hours && hours > 1 ? 's' : ''}
              </strong>
              .
            </p>
          </Card>
        )}
      </form>
      <SaveBar always />
    </>
  );
}
