'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle } from 'lucide-react';
import { TimeAgo } from '@/components/dashboard/TimeAgo';
import { alertPath } from '@/lib/deliverability/alert-links';

interface OpenAlert {
  id: string;
  kind: string;
  key: string;
  message: string;
  createdAt: string;
}

/** Red banner list of open deliverability alerts. Hidden when there are none. Dismiss is for admins only. */
export function AlertBanner() {
  const [alerts, setAlerts] = useState<OpenAlert[]>([]);
  const [canDismiss, setCanDismiss] = useState(false);

  useEffect(() => {
    let live = true;
    fetch('/api/alerts')
      .then((res) => res.json())
      .then((json) => {
        if (!live || !json.success) return;
        setAlerts(json.data.alerts);
        setCanDismiss(Boolean(json.data.canDismiss));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const dismiss = async (id: string) => {
    try {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (res.ok) setAlerts((list) => list.filter((a) => a.id !== id));
    } catch {
      /* the alert stays; try again */
    }
  };

  if (alerts.length === 0) return null;
  return (
    <div className="space-y-2">
      {alerts.map((a) => (
        <div
          key={a.id}
          role="alert"
          className="p-4 rounded-2xl text-sm flex flex-col sm:flex-row sm:items-center gap-3 bg-rose-50 text-rose-800 border border-rose-200"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <p className="min-w-0 flex-1 break-words">
            {a.message} <span className="text-rose-700/80">(<TimeAgo date={a.createdAt} />)</span>{' '}
            <Link href={alertPath(a.kind, a.key)} className="underline font-medium">
              Fix it
            </Link>
          </p>
          {canDismiss && (
            <button
              type="button"
              onClick={() => dismiss(a.id)}
              className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-rose-800 text-sm font-medium hover:bg-rose-100"
            >
              Dismiss
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
