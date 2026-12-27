'use client';

import React from 'react';
import { LeadsWebhookCard } from '@/components/settings/LeadsWebhookCard';
import { SaveBar, SettingsInput, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card, Field } from '../_components/ui';

export default function IntegrationsSettingsPage() {
  const { system, errors } = useSettings();

  return (
    <>
      <PageIntro slug="integrations" />
      <Card
        title="Inbound leads webhook"
        description="Post new leads here from Zapier, Pabbly, Make or any tool. They join your list and start your welcome automations."
      >
        {system?.leadsWebhook ? (
          <LeadsWebhookCard url={system.leadsWebhook.url} />
        ) : (
          <p className="text-sm text-stone-500">The webhook is not available on this installation.</p>
        )}
      </Card>
      <Card
        title="Signup form bot check"
        description="Cloudflare Turnstile stops bots from using your signup forms. Create a widget in the Cloudflare dashboard, add the sites where your forms appear, and paste both keys here. Only forms added with the one-line script show the check. Other forms that send to a form's submit address will be refused. Clear the site key to turn it off."
      >
        <div className="space-y-4">
          <Field id="settings-turnstileSiteKey" label="Site key" error={errors.turnstileSiteKey}>
            <SettingsInput field="turnstileSiteKey" mono />
          </Field>
          <Field id="settings-turnstileSecret" label="Secret key" error={errors.turnstileSecret}>
            <SettingsInput field="turnstileSecret" mono secret />
          </Field>
        </div>
      </Card>
      <SaveBar />
    </>
  );
}
