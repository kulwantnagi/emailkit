import { AlertCircle, AlertTriangle } from 'lucide-react';
import type { PresendCheck } from '@/lib/deliverability/presend';

/** What to fix before sending. Blocking items are red; the rest are advice. */
export function PresendChecklist({ checks }: { checks: PresendCheck[] }) {
  if (checks.length === 0) return null;
  const blocked = checks.some((check) => check.severity === 'block');
  const sorted = [...checks].sort((a, b) => Number(b.severity === 'block') - Number(a.severity === 'block'));

  return (
    <div role="status" className="bg-white p-4 rounded-2xl border border-stone-200/80 space-y-2">
      <h3 className="text-xs font-medium text-stone-800">{blocked ? 'Fix before sending' : 'Worth a look'}</h3>
      <ul className="space-y-1.5">
        {sorted.map((check) => {
          const isBlock = check.severity === 'block';
          const Icon = isBlock ? AlertCircle : AlertTriangle;
          return (
            <li
              key={check.id}
              className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs ${
                isBlock ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{check.message}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
