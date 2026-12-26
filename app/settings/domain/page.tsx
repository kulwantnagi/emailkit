'use client';

import React from 'react';
import { SenderDomainCard } from '@/components/settings/SenderDomainCard';
import { WebhookSetup } from '@/components/settings/WebhookSetup';
import { SaveBar, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card } from '../_components/ui';

export default function DomainSettingsPage() {
  const { form, saved, savedSecrets, errors, system, update, save } = useSettings();
  const webhookUrl = system?.webhook?.urls[saved.provider];

  return (
    <>
      <PageIntro slug="domain" />
      <Card title="Domain records" description="SPF, DKIM and DMARC for the domain of your saved From email. On Amazon SES, also MAIL FROM and your SES account.">
        <SenderDomainCard />
      </Card>
      {system?.webhook && webhookUrl && (
        <Card
          title="Bounces and spam complaints"
          description="Connect your provider's webhook so bounced and complaining addresses leave your list automatically. Campaign auto-pause and the 7-day sending stop count these events: without the webhook the rates stay at 0 and neither ever fires."
        >
          <WebhookSetup
            provider={saved.provider}
            url={webhookUrl}
            token={system.webhook.token}
            signingSecret={{
              value: form.resendWebhookSecret,
              savedHint: savedSecrets.resendWebhookSecret,
              error: errors.resendWebhookSecret,
              onChange: (value) => update('resendWebhookSecret', value),
            }}
            onSubmit={save}
          />
        </Card>
      )}
      <SaveBar />
    </>
  );
}
