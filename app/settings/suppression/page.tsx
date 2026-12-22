'use client';

import React from 'react';
import { SuppressionCard } from '@/components/settings/SuppressionCard';
import { SaveBar } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card } from '../_components/ui';

export default function SuppressionSettingsPage() {
  return (
    <>
      <PageIntro slug="suppression" />
      <Card description="People who bounced, complained, or unsubscribed and were later deleted. Imports never add them back.">
        <SuppressionCard />
      </Card>
      <SaveBar />
    </>
  );
}
