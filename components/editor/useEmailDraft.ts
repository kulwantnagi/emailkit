'use client';

import { useCallback, useRef, useState } from 'react';
import { textToHtml, htmlToPlainText } from '@/lib/messaging/email-compiler';

export type DraftMode = 'text' | 'html' | 'preview';

export interface EmailDraft {
  mode: DraftMode;
  switchMode: (mode: DraftMode) => void;
  /** Normal-text source shown in the slash editor. */
  text: string;
  setText: (text: string) => void;
  /** The HTML that gets saved and sent, whatever mode the editor is in. */
  html: string;
  setHtml: (html: string) => void;
  /** Replace the draft with saved HTML (e.g. when another sequence step is selected). */
  load: (html: string) => void;
}

/**
 * Email Draft module state: keeps normal text and HTML in sync, and only re-derives
 * the text from HTML when the HTML was actually edited, so toggling modes is lossless.
 */
export function useEmailDraft(initial: { text?: string; html?: string } = {}): EmailDraft {
  const [mode, setMode] = useState<DraftMode>('text');
  const [text, setTextState] = useState(() =>
    initial.html !== undefined ? htmlToPlainText(initial.html) : initial.text || ''
  );
  const [html, setHtmlState] = useState(() => initial.html ?? textToHtml(initial.text || ''));
  const lastGeneratedHtml = useRef(html);

  const setText = useCallback((next: string) => {
    const compiled = textToHtml(next);
    setTextState(next);
    setHtmlState(compiled);
    lastGeneratedHtml.current = compiled;
  }, []);

  const setHtml = useCallback((next: string) => setHtmlState(next), []);

  const load = useCallback((saved: string) => {
    setHtmlState(saved);
    setTextState(htmlToPlainText(saved));
    lastGeneratedHtml.current = saved;
  }, []);

  const switchMode = useCallback(
    (next: DraftMode) => {
      if (next === 'text' && mode !== 'text' && html.trim() !== lastGeneratedHtml.current.trim()) {
        const extracted = htmlToPlainText(html);
        if (extracted.trim()) {
          setTextState(extracted);
          lastGeneratedHtml.current = html;
        }
      }
      setMode(next);
    },
    [mode, html]
  );

  return { mode, switchMode, text, setText, html, setHtml, load };
}
