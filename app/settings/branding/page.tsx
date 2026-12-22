'use client';

import React from 'react';
import { BrandingCard } from '@/components/settings/BrandingCard';
import { SaveBar } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card } from '../_components/ui';

export default function BrandingSettingsPage() {
  return (
    <>
      <PageIntro slug="branding" />
      <Card description="Changes here save as soon as you make them.">
        <BrandingCard />
      </Card>
      <SaveBar />
    </>
  );
}
