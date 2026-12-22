'use client';

import React from 'react';
import { Code, Eye, Type } from 'lucide-react';
import { EmailSlashEditor } from '@/components/editor/EmailSlashEditor';
import { previewHtml } from '@/lib/email/render';
import { useBrandHeaderLogo } from '@/components/editor/useBrandHeaderLogo';
import type { DraftMode, EmailDraft } from '@/components/editor/useEmailDraft';

interface EmailDraftEditorProps {
  draft: EmailDraft;
  rows?: number;
  /** Show the Live Preview tab (off where the page has its own preview). */
  showPreview?: boolean;
  /** Tailwind classes for the active Normal Text / Preview tab text and the HTML header icon. */
  accentClass?: string;
  title?: string;
  compact?: boolean;
}

const DESCRIPTIONS: Record<DraftMode, string> = {
  text: 'Compose in normal text (type "/" for formatting)',
  html: 'Raw HTML source code editor',
  preview: 'How a subscriber will see it, footer included',
};

/** Email Draft module UI: one editor for campaigns, sequence steps and workflow emails. */
export function EmailDraftEditor({
  draft,
  rows = 16,
  showPreview = true,
  accentClass = 'text-indigo-600',
  title = 'Email Body & Design',
  compact = false,
}: EmailDraftEditorProps) {
  const headerLogo = useBrandHeaderLogo();
  const tab = (mode: DraftMode, label: string, Icon: typeof Type) => {
    const active = draft.mode === mode;
    const activeClass = mode === 'html' ? 'bg-stone-900 text-white' : `bg-white ${accentClass}`;
    return (
      <button
        type="button"
        onClick={() => draft.switchMode(mode)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap rounded-lg transition-all ${
          active ? `${activeClass}  font-medium` : 'text-stone-600 hover:text-stone-900'
        }`}
      >
        <Icon className="w-3.5 h-3.5" />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        {!compact && (
          <div>
            <h3 className="text-sm font-medium text-stone-800">{title}</h3>
            <p className="text-xs text-stone-400">{DESCRIPTIONS[draft.mode]}</p>
          </div>
        )}
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-xl border border-stone-200/80 self-start">
          {tab('text', compact ? 'Text' : 'Normal Text', Type)}
          {tab('html', compact ? 'HTML' : 'HTML Code', Code)}
          {showPreview && tab('preview', 'Preview', Eye)}
        </div>
      </div>

      {draft.mode === 'text' && (
        <EmailSlashEditor
          value={draft.text}
          onChange={draft.setText}
          rows={rows}
          placeholder="Type your email here in normal text... Type / for headings, lists, images, quotes and buttons"
        />
      )}

      {draft.mode === 'html' && (
        <div>
          <div className="flex items-center justify-between px-3.5 py-2 bg-stone-800 text-stone-300 text-xs font-mono rounded-t-xl border border-b-0 border-stone-700">
            <span className="flex items-center gap-1.5 font-semibold text-stone-200">
              <Code className={`w-3.5 h-3.5 ${accentClass}`} />
              HTML Source Code
            </span>
            <span className="text-2xs text-stone-400">Raw HTML mode</span>
          </div>
          <textarea
            value={draft.html}
            onChange={(e) => draft.setHtml(e.target.value)}
            rows={rows}
            className="w-full p-4 font-mono text-xs bg-stone-900 text-stone-100 rounded-b-xl border border-stone-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 leading-relaxed resize-y"
            placeholder="<html>...write or paste email template code...</html>"
          />
        </div>
      )}

      {draft.mode === 'preview' && (
        <iframe
          title="Email Preview"
          srcDoc={previewHtml(draft.html, { headerLogo })}
          className="w-full min-h-[420px] rounded-2xl border border-stone-200 bg-white"
        />
      )}
    </div>
  );
}
