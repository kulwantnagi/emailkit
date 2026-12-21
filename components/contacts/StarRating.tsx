import React from 'react';
import { Star } from 'lucide-react';

interface StarRatingProps {
  score?: number | null;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

export function StarRating({ score = 3, size = 'sm', showLabel = false }: StarRatingProps) {
  const safeScore = Math.max(1, Math.min(5, score || 3));

  const sizeClass = size === 'sm' ? 'w-3 h-3' : size === 'md' ? 'w-4 h-4' : 'w-5 h-5';

  const labelText =
    safeScore === 5
      ? '5 Stars • Highly Active'
      : safeScore === 4
      ? '4 Stars • Active'
      : safeScore === 3
      ? '3 Stars • Moderate'
      : safeScore === 2
      ? '2 Stars • Cooling Down'
      : '1 Star • Cold';

  return (
    <div className="inline-flex items-center gap-1.5" title={labelText}>
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((starIndex) => {
          const isFilled = starIndex <= safeScore;
          return (
            <Star
              key={starIndex}
              className={`${sizeClass} ${
                isFilled
                  ? safeScore === 1
                    ? 'fill-cyan-400 text-cyan-500'
                    : 'fill-[#2E9E5B] text-[#71be00]'
                  : 'fill-stone-100 text-stone-300'
              } transition-colors`}
            />
          );
        })}
      </div>
      {showLabel && (
        <span
          className={`text-[11px] font-medium ${
            safeScore === 1
              ? 'text-cyan-700'
              : safeScore >= 4
              ? 'text-[#2e5900]'
              : 'text-stone-600'
          }`}
        >
          {labelText}
        </span>
      )}
    </div>
  );
}
