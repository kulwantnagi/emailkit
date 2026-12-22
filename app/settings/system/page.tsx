'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { SaveBar, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card, SECONDARY_BUTTON } from '../_components/ui';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
      <dt className="text-xs font-medium text-stone-700">{label}</dt>
      <dd className="text-xs text-stone-600 break-all">{children}</dd>
    </div>
  );
}

export default function SystemSettingsPage() {
  const { system } = useSettings();

  return (
    <>
      <PageIntro slug="system" />
      {system && (
        <Card title="Installation" description="Set when the app is deployed; shown for reference.">
          <dl className="divide-y divide-stone-100">
            <Row label="App address">
              <span className="font-mono">{system.appUrl}</span>
            </Row>
            <Row label="Unsubscribe page">
              <span className="font-mono">{system.appUrl}/unsubscribe</span>
            </Row>
            <Row label="Scheduler trigger">
              {system.scheduledJobsSecured ? (
                <span className="font-semibold text-emerald-700 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Secured with CRON_SECRET
                </span>
              ) : (
                <span className="font-semibold text-amber-700 inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> CRON_SECRET is not set, so /api/cron/tick is off
                </span>
              )}
            </Row>
          </dl>
        </Card>
      )}
      <Card title="Team and access" description="Invite team members and set what each role can do.">
        <Link href="/team" className={`${SECONDARY_BUTTON} group`}>
          <span>Manage team</span>
          <ArrowRight className="w-4 h-4 text-stone-500 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </Card>
      <SaveBar />
    </>
  );
}
