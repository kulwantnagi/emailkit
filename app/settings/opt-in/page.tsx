'use client';

import React from 'react';
import { SaveBar, SettingsInput, useSettings } from '../_components/SettingsContext';
import { PageIntro } from '../_components/PageIntro';
import { Card, Field, INPUT_CLASS } from '../_components/ui';

export default function OptInSettingsPage() {
  const { form, errors, templates, update, save } = useSettings();

  return (
    <>
      <PageIntro slug="opt-in" />
      <form onSubmit={save} noValidate>
        <Card description="The default for every double opt-in form. A form can set its own.">
          <div className="space-y-4">
            <Field
              id="settings-optInTemplateId"
              label="Template"
              hint="Use a saved template's subject and layout instead of the standard one."
            >
              <select
                id="settings-optInTemplateId"
                value={form.optInTemplateId}
                onChange={(e) => {
                  const id = e.target.value;
                  update('optInTemplateId', id);
                  const selected = id ? templates.find((t) => t.id === id) : undefined;
                  if (selected && !form.optInSubject) update('optInSubject', selected.subject);
                }}
                className={`${INPUT_CLASS} border-stone-200 bg-white`}
              >
                <option value="">Standard confirmation layout</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.category || 'marketing'})
                  </option>
                ))}
              </select>
            </Field>

            <Field id="settings-optInSubject" label="Subject" hint="Variables: {{senderName}}, {{firstName}}" error={errors.optInSubject}>
              <SettingsInput field="optInSubject" placeholder="Please confirm your subscription to {{senderName}}" />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field id="settings-optInHeading" label="Heading" error={errors.optInHeading}>
                <SettingsInput field="optInHeading" placeholder="Confirm your subscription" />
              </Field>
              <Field id="settings-optInButtonText" label="Button text" error={errors.optInButtonText}>
                <SettingsInput field="optInButtonText" placeholder="Yes, subscribe me" />
              </Field>
            </div>

            <Field
              id="settings-optInMessage"
              label="Message"
              hint="Leave blank for the standard text. Variables: {{senderName}}, {{firstName}}"
              error={errors.optInMessage}
            >
              <textarea
                id="settings-optInMessage"
                rows={3}
                value={form.optInMessage}
                onChange={(e) => update('optInMessage', e.target.value)}
                placeholder="Please confirm that you want to receive emails from {{senderName}}."
                className={`${INPUT_CLASS} resize-y ${errors.optInMessage ? 'border-rose-300' : 'border-stone-200'}`}
              />
            </Field>
          </div>
        </Card>
      </form>
      <SaveBar always />
    </>
  );
}
