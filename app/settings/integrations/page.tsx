'use client';

import React from 'react';
import { LeadsWebhookCard } from '@/components/settings/LeadsWebhookCard';
import { SaveBar, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card } from '../_components/ui';

export default function IntegrationsSettingsPage() {
  const { system } = useSettings();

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
      <SaveBar />
    </>
  );
}
