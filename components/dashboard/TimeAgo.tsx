'use client';

import { useEffect, useState } from 'react';

export function timeAgo(date: Date | string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(date).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? 'a minute ago' : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? 'an hour ago' : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d < 30) return d === 1 ? 'a day ago' : `${d} days ago`;
  const mo = Math.round(d / 30);
  if (mo < 12) return mo === 1 ? 'a month ago' : `${mo} months ago`;
  const y = Math.round(mo / 12);
  return y === 1 ? 'a year ago' : `${y} years ago`;
}

/* Rendered on the server first, then kept fresh against the reader's clock. */
export function TimeAgo({ date }: { date: Date | string }) {
  const [label, setLabel] = useState(() => timeAgo(date));
  useEffect(() => {
    setLabel(timeAgo(date));
    const t = setInterval(() => setLabel(timeAgo(date)), 60_000);
    return () => clearInterval(t);
  }, [date]);
  return <time dateTime={new Date(date).toISOString()} suppressHydrationWarning>{label}</time>;
}
