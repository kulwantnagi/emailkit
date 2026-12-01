'use client';

import { useRef } from 'react';

/**
 * Remembers the element that had focus when `open` turned true, so a dialog opened from
 * state (not a ui-sdk trigger) can hand focus back to it on close.
 */
export function useOpener(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  // Read during render: by the time effects run, the dialog has already moved focus.
  if (open && !wasOpen.current && typeof document !== 'undefined') {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  wasOpen.current = open;
  return () => (opener.current?.isConnected ? opener.current : null);
}
