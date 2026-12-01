'use client';

import React, { useState, useRef } from 'react';
import { Users, UserPlus, UserMinus, TrendingUp, Sparkles } from 'lucide-react';

export interface TimeSeriesPoint {
  date: string;
  label: string;
  totalSubscribers: number;
  newSubscribers: number;
  unsubscribed: number;
  netGain: number;
}

export interface SourceItem {
  name: string;
  count: number;
  color: string;
  share: number;
}

export interface EngagementScoreItem {
  stars: number;
  label: string;
  description: string;
  count: number;
  percentage: number;
  color: string;
}

// Helper to construct smooth cubic bezier SVG path
function getCurvedPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = i > 0 ? points[i - 1] : points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = i < points.length - 2 ? points[i + 2] : p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/* =========================================================================
   1. TOTAL CONFIRMED SUBSCRIBERS OVER TIME (Spline + Area + Mouse Tracking)
   ========================================================================= */
export function TotalSubscribersChart({ data }: { data: TimeSeriesPoint[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="h-72 flex items-center justify-center text-slate-400 text-sm">
        No subscriber timeline data available for this range
      </div>
    );
  }

  const values = data.map((d) => d.totalSubscribers);
  const rawMax = Math.max(...values, 1);
  const maxVal = Math.ceil(rawMax * 1.25) || 5;
  const minVal = 0;

  const width = 1000;
  const height = 300;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 25;
  const padBottom = 35;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const points = data.map((d, i) => {
    const x = padLeft + (data.length > 1 ? (i / (data.length - 1)) * chartW : chartW / 2);
    const y = padTop + chartH - ((d.totalSubscribers - minVal) / (maxVal - minVal)) * chartH;
    return { x, y, data: d };
  });

  const splineD = getCurvedPath(points);
  const areaD =
    points.length > 1
      ? `${splineD} L ${points[points.length - 1].x} ${padTop + chartH} L ${points[0].x} ${padTop + chartH} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((pct) => ({
    val: Math.round(minVal + pct * (maxVal - minVal)),
    y: padTop + chartH - pct * chartH,
  }));

  // X ticks evenly spaced
  const xTickStep = Math.max(1, Math.floor(data.length / 6));
  const xTicks = points.filter((_, idx) => idx % xTickStep === 0 || idx === points.length - 1);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const svgX = (mouseX / rect.width) * width;

    // Find closest point
    let closestIdx = 0;
    let minDiff = Infinity;
    points.forEach((p, idx) => {
      const diff = Math.abs(p.x - svgX);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = idx;
      }
    });
    setHoverIndex(closestIdx);
  };

  const activePoint = hoverIndex !== null ? points[hoverIndex] : points[points.length - 1];

  return (
    <div className="relative w-full select-none" ref={containerRef} onMouseMove={handleMouseMove} onMouseLeave={() => setHoverIndex(null)}>
      {/* Interactive Tooltip Card */}
      {activePoint && (
        <div
          className="absolute z-20 pointer-events-none transition-all duration-75 ease-out"
          style={{
            left: `${(activePoint.x / width) * 100}%`,
            top: `${(activePoint.y / height) * 100}%`,
            transform: 'translate(-50%, -125%)',
          }}
        >
          <div className="bg-slate-900/95 backdrop-blur-md text-white px-3.5 py-2 rounded-xl shadow-xl border border-slate-700/80 text-xs whitespace-nowrap">
            <p className="text-[10px] text-slate-400 font-medium">{activePoint.data.label}</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-[#8BE600]" />
              <span className="font-extrabold text-sm text-white">
                {activePoint.data.totalSubscribers.toLocaleString()}
              </span>
              <span className="text-[11px] text-slate-300">confirmed</span>
            </div>
            {activePoint.data.netGain !== 0 && (
              <p
                className={`text-[10px] font-bold mt-1 ${
                  activePoint.data.netGain > 0 ? 'text-[#8BE600]' : 'text-rose-400'
                }`}
              >
                {activePoint.data.netGain > 0 ? `+${activePoint.data.netGain}` : activePoint.data.netGain} net change
              </p>
            )}
          </div>
        </div>
      )}

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id="kitSubscribersAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8BE600" stopOpacity="0.28" />
            <stop offset="60%" stopColor="#8BE600" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#8BE600" stopOpacity="0.0" />
          </linearGradient>
          <linearGradient id="kitLineStrokeGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#8BE600" />
          </linearGradient>
          <filter id="glowSubscribers" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="4" floodColor="#8BE600" floodOpacity="0.35" />
          </filter>
        </defs>

        {/* Horizontal Grid Lines */}
        {yTicks.map((t, idx) => (
          <g key={idx}>
            <line
              x1={padLeft}
              y1={t.y}
              x2={width - padRight}
              y2={t.y}
              stroke="#E2E8F0"
              strokeDasharray={idx === 0 ? undefined : '3 3'}
              strokeWidth={idx === 0 ? 1.2 : 0.8}
            />
            <text x={padLeft - 10} y={t.y + 4} textAnchor="end" className="text-[11px] fill-slate-400 font-medium">
              {t.val}
            </text>
          </g>
        ))}

        {/* Area Fill */}
        {areaD && <path d={areaD} fill="url(#kitSubscribersAreaGrad)" />}

        {/* Spline Path */}
        {splineD && (
          <path
            d={splineD}
            fill="none"
            stroke="url(#kitLineStrokeGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#glowSubscribers)"
          />
        )}

        {/* Active Vertical Hover Indicator */}
        {activePoint && (
          <g>
            <line
              x1={activePoint.x}
              y1={padTop}
              x2={activePoint.x}
              y2={padTop + chartH}
              stroke="#8BE600"
              strokeWidth="1.5"
              strokeDasharray="3 3"
              opacity="0.8"
            />
            <circle cx={activePoint.x} cy={activePoint.y} r="6" fill="#0B0B0B" stroke="#8BE600" strokeWidth="3" />
            <circle cx={activePoint.x} cy={activePoint.y} r="2.5" fill="#8BE600" />
          </g>
        )}

        {/* X Axis Labels */}
        {xTicks.map((p, idx) => (
          <text
            key={idx}
            x={p.x}
            y={height - 10}
            textAnchor="middle"
            className="text-[11px] fill-slate-500 font-medium"
          >
            {p.data.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

/* =========================================================================
   2. NET SUBSCRIBER GROWTH (New vs Unsubscribed vs Net Line)
   ========================================================================= */
export function NetGrowthChart({ data }: { data: TimeSeriesPoint[] }) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-slate-400 text-sm">
        No net growth data available for this range
      </div>
    );
  }

  const maxGain = Math.max(...data.map((d) => d.newSubscribers), 1);
  const maxLoss = Math.max(...data.map((d) => d.unsubscribed), 0);
  const ceiling = Math.max(maxGain, maxLoss, 3);

  const width = 1000;
  const height = 260;
  const padLeft = 45;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 35;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const zeroY = padTop + chartH / 2; // Symmetric zero axis

  const barStep = chartW / data.length;
  const barWidth = Math.max(4, Math.min(24, barStep * 0.45));

  // Compute points for Net Line
  const netPoints = data.map((d, i) => {
    const x = padLeft + i * barStep + barStep / 2;
    const y = zeroY - (d.netGain / ceiling) * (chartH / 2);
    return { x, y, data: d };
  });

  const netLineD = getCurvedPath(netPoints);

  const active = hoverIndex !== null ? data[hoverIndex] : null;

  return (
    <div className="relative w-full select-none" onMouseLeave={() => setHoverIndex(null)}>
      {active && hoverIndex !== null && (
        <div
          className="absolute z-20 pointer-events-none transition-all duration-75"
          style={{
            left: `${((padLeft + hoverIndex * barStep + barStep / 2) / width) * 100}%`,
            top: '30%',
            transform: 'translate(-50%, -100%)',
          }}
        >
          <div className="bg-slate-900/95 backdrop-blur-md text-white px-3.5 py-2.5 rounded-xl shadow-xl border border-slate-700/80 text-xs whitespace-nowrap">
            <p className="text-[10px] text-slate-400 font-medium mb-1.5">{active.label}</p>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-[#3B82F6]" />
                  New Subscribers
                </span>
                <span className="font-bold text-white">+{active.newSubscribers}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Cancellations
                </span>
                <span className="font-bold text-rose-400">-{active.unsubscribed}</span>
              </div>
              <div className="pt-1 border-t border-slate-800 flex items-center justify-between gap-4 font-extrabold">
                <span className="text-slate-200">Net Growth</span>
                <span className={active.netGain >= 0 ? 'text-[#8BE600]' : 'text-rose-400'}>
                  {active.netGain > 0 ? `+${active.netGain}` : active.netGain}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible" preserveAspectRatio="none">
        <defs>
          <linearGradient id="kitGainBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#60A5FA" />
          </linearGradient>
          <linearGradient id="kitLossBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FB7185" />
            <stop offset="100%" stopColor="#E11D48" />
          </linearGradient>
        </defs>

        {/* Y Axis ticks */}
        <line x1={padLeft} y1={padTop} x2={width - padRight} y2={padTop} stroke="#F1F5F9" strokeWidth="1" />
        <line x1={padLeft} y1={zeroY} x2={width - padRight} y2={zeroY} stroke="#CBD5E1" strokeWidth="1.2" />
        <line
          x1={padLeft}
          y1={padTop + chartH}
          x2={width - padRight}
          y2={padTop + chartH}
          stroke="#F1F5F9"
          strokeWidth="1"
        />

        <text x={padLeft - 10} y={padTop + 4} textAnchor="end" className="text-[10px] fill-slate-400 font-medium">
          +{ceiling}
        </text>
        <text x={padLeft - 10} y={zeroY + 3} textAnchor="end" className="text-[10px] fill-slate-500 font-bold">
          0
        </text>
        <text
          x={padLeft - 10}
          y={padTop + chartH}
          textAnchor="end"
          className="text-[10px] fill-slate-400 font-medium"
        >
          -{ceiling}
        </text>

        {/* Bars */}
        {data.map((d, i) => {
          const x = padLeft + i * barStep + (barStep - barWidth) / 2;
          const gainHeight = (d.newSubscribers / ceiling) * (chartH / 2);
          const lossHeight = (d.unsubscribed / ceiling) * (chartH / 2);

          return (
            <g
              key={i}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIndex(i)}
            >
              {/* Background hover bar column */}
              <rect
                x={padLeft + i * barStep}
                y={padTop}
                width={barStep}
                height={chartH}
                fill={hoverIndex === i ? '#F1F5F9' : 'transparent'}
                opacity="0.6"
              />

              {/* New Subscribers Gain Bar (upward) */}
              {d.newSubscribers > 0 && (
                <rect
                  x={x}
                  y={zeroY - gainHeight}
                  width={barWidth}
                  height={gainHeight}
                  rx="3"
                  fill="url(#kitGainBarGrad)"
                />
              )}

              {/* Unsubscribed Loss Bar (downward) */}
              {d.unsubscribed > 0 && (
                <rect
                  x={x}
                  y={zeroY}
                  width={barWidth}
                  height={lossHeight}
                  rx="3"
                  fill="url(#kitLossBarGrad)"
                />
              )}
            </g>
          );
        })}

        {/* Net Change Line */}
        {netLineD && (
          <path
            d={netLineD}
            fill="none"
            stroke="#0B0B0B"
            strokeWidth="2"
            strokeDasharray="4 4"
            className="pointer-events-none"
          />
        )}

        {/* X Axis Labels */}
        {data
          .filter((_, i) => i % Math.max(1, Math.floor(data.length / 6)) === 0 || i === data.length - 1)
          .map((d, i) => {
            const origIndex = data.indexOf(d);
            const x = padLeft + origIndex * barStep + barStep / 2;
            return (
              <text
                key={i}
                x={x}
                y={height - 10}
                textAnchor="middle"
                className="text-[10px] fill-slate-400 font-medium"
              >
                {d.label}
              </text>
            );
          })}
      </svg>
    </div>
  );
}

/* =========================================================================
   3. SOURCE BREAKDOWN (Acquisition Channels)
   ========================================================================= */
export function SourceBreakdownChart({ sources }: { sources: SourceItem[] }) {
  const total = sources.reduce((acc, s) => acc + s.count, 0) || 1;

  return (
    <div className="space-y-4">
      {/* Segmented multi-color distribution bar */}
      <div className="h-3 w-full bg-slate-100 rounded-full overflow-hidden flex shadow-inner">
        {sources.map((s, idx) => (
          <div
            key={idx}
            className="h-full transition-all duration-500 first:rounded-l-full last:rounded-r-full"
            style={{
              width: `${(s.count / total) * 100}%`,
              backgroundColor: s.color,
            }}
            title={`${s.name}: ${s.count} (${s.share}%)`}
          />
        ))}
      </div>

      {/* Breakdown list items */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
        {sources.map((s, idx) => (
          <div
            key={idx}
            className="p-3 rounded-xl border border-slate-100 bg-white hover:border-slate-200 hover:shadow-xs transition-all flex items-center justify-between"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-3 h-3 rounded-md shrink-0" style={{ backgroundColor: s.color }} />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800 truncate">{s.name}</p>
                <p className="text-[11px] text-slate-400 font-medium">{s.share}% of audience</p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-sm font-extrabold text-slate-900">{s.count.toLocaleString()}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* =========================================================================
   4. ENGAGEMENT RATE TREND (Open Rate % vs Click Rate %)
   ========================================================================= */
export function EngagementRateChart({
  campaigns,
}: {
  campaigns: { title: string; openRate: number; clickRate: number; sentAt: string }[];
}) {
  if (!campaigns || campaigns.length === 0) {
    return (
      <div className="h-52 flex flex-col items-center justify-center text-center p-6 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
        <Sparkles className="w-7 h-7 text-slate-300 mb-2" />
        <p className="text-xs font-bold text-slate-700">No campaigns recorded yet</p>
        <p className="text-[11px] text-slate-400 mt-0.5 max-w-xs">
          Broadcast email open & click performance will appear here automatically when campaigns are sent.
        </p>
      </div>
    );
  }

  const width = 600;
  const height = 220;
  const padLeft = 40;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 30;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const openPoints = campaigns.map((c, i) => ({
    x: padLeft + (campaigns.length > 1 ? (i / (campaigns.length - 1)) * chartW : chartW / 2),
    y: padTop + chartH - (Math.min(100, c.openRate) / 100) * chartH,
  }));

  const clickPoints = campaigns.map((c, i) => ({
    x: padLeft + (campaigns.length > 1 ? (i / (campaigns.length - 1)) * chartW : chartW / 2),
    y: padTop + chartH - (Math.min(100, c.clickRate) / 100) * chartH,
  }));

  return (
    <div className="w-full">
      <div className="flex items-center gap-4 mb-2 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6]" />
          <span className="font-semibold text-slate-700">Open Rate %</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#8BE600]" />
          <span className="font-semibold text-slate-700">Click Rate %</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible" preserveAspectRatio="none">
        {/* Y ticks 0%, 50%, 100% */}
        {[0, 0.5, 1].map((p, idx) => {
          const y = padTop + chartH - p * chartH;
          return (
            <g key={idx}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#E2E8F0" strokeWidth="0.8" />
              <text x={padLeft - 8} y={y + 3} textAnchor="end" className="text-[10px] fill-slate-400 font-medium">
                {p * 100}%
              </text>
            </g>
          );
        })}

        {/* Lines */}
        <path d={getCurvedPath(openPoints)} fill="none" stroke="#3B82F6" strokeWidth="2.5" strokeLinecap="round" />
        <path d={getCurvedPath(clickPoints)} fill="none" stroke="#8BE600" strokeWidth="2.5" strokeLinecap="round" />

        {/* Dots */}
        {openPoints.map((p, i) => (
          <circle key={`o-${i}`} cx={p.x} cy={p.y} r="3.5" fill="#3B82F6" stroke="#fff" strokeWidth="1.5" />
        ))}
        {clickPoints.map((p, i) => (
          <circle key={`c-${i}`} cx={p.x} cy={p.y} r="3.5" fill="#8BE600" stroke="#111" strokeWidth="1.5" />
        ))}
      </svg>
    </div>
  );
}
