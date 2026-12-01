'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Calendar,
  Filter,
  Download,
  RefreshCw,
  ChevronDown,
  Check,
  Tag as TagIcon,
  Layers,
  X,
} from 'lucide-react';

interface AnalyticsFilterBarProps {
  range: string;
  setRange: (r: string) => void;
  grouping: 'daily' | 'weekly' | 'monthly';
  setGrouping: (g: 'daily' | 'weekly' | 'monthly') => void;
  selectedTagId: string;
  setSelectedTagId: (id: string) => void;
  selectedSegmentId: string;
  setSelectedSegmentId: (id: string) => void;
  tags: { id: string; name: string; color: string; count: number }[];
  segments: { id: string; name: string }[];
  isLoading: boolean;
  onRefresh: () => void;
  onExportCSV: () => void;
}

const RANGE_OPTIONS = [
  { label: 'Past 7 days', value: '7d' },
  { label: 'Past 30 days', value: '30d' },
  { label: 'Past 90 days', value: '90d' },
  { label: 'Past 12 months', value: '12m' },
  { label: 'All time', value: 'all' },
];

export function AnalyticsFilterBar({
  range,
  setRange,
  grouping,
  setGrouping,
  selectedTagId,
  setSelectedTagId,
  selectedSegmentId,
  setSelectedSegmentId,
  tags,
  segments,
  isLoading,
  onRefresh,
  onExportCSV,
}: AnalyticsFilterBarProps) {
  const [showRangeDropdown, setShowRangeDropdown] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);

  const rangeRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (rangeRef.current && !rangeRef.current.contains(event.target as Node)) {
        setShowRangeDropdown(false);
      }
      if (filterRef.current && !filterRef.current.contains(event.target as Node)) {
        setShowFilterModal(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const activeRangeLabel = RANGE_OPTIONS.find((o) => o.value === range)?.label || 'Past 30 days';
  const hasActiveFilters = selectedTagId !== 'ALL' || selectedSegmentId !== 'ALL';

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-2.5 rounded-2xl border border-slate-200/90 shadow-2xs">
      <div className="flex items-center gap-2 flex-wrap">
        {/* Date Range Selector */}
        <div className="relative" ref={rangeRef}>
          <button
            type="button"
            onClick={() => setShowRangeDropdown(!showRangeDropdown)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 transition-all cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span>{activeRangeLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showRangeDropdown && (
            <div className="absolute left-0 mt-2 w-48 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 divide-y divide-slate-100">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setRange(opt.value);
                    setShowRangeDropdown(false);
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-between transition-colors"
                >
                  <span>{opt.label}</span>
                  {range === opt.value && <Check className="w-3.5 h-3.5 text-[#1B3600]" />}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Filter by Tag / Segment button */}
        <div className="relative" ref={filterRef}>
          <button
            type="button"
            onClick={() => setShowFilterModal(!showFilterModal)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
              hasActiveFilters
                ? 'bg-[#8BE600]/15 text-[#1B3600] border-[#8BE600]/40'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
            {hasActiveFilters && (
              <span className="w-2 h-2 rounded-full bg-[#8BE600]" />
            )}
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {showFilterModal && (
            <div className="absolute left-0 sm:left-auto mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 z-30 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="font-extrabold text-xs text-slate-900">Filter Audience</span>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTagId('ALL');
                      setSelectedSegmentId('ALL');
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>

              {/* Tag selector */}
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <TagIcon className="w-3 h-3 text-slate-400" />
                  By Tag
                </label>
                <select
                  value={selectedTagId}
                  onChange={(e) => setSelectedTagId(e.target.value)}
                  className="w-full text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600]"
                >
                  <option value="ALL">All Tags</option>
                  {tags.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.count})
                    </option>
                  ))}
                </select>
              </div>

              {/* Segment selector */}
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
                  <Layers className="w-3 h-3 text-slate-400" />
                  By Dynamic Segment
                </label>
                <select
                  value={selectedSegmentId}
                  onChange={(e) => setSelectedSegmentId(e.target.value)}
                  className="w-full text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600]"
                >
                  <option value="ALL">All Segments</option>
                  {segments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowFilterModal(false)}
                className="w-full py-2 bg-[#0B0B0B] text-white font-bold text-xs rounded-xl hover:bg-slate-800 transition-colors"
              >
                Apply Filters
              </button>
            </div>
          )}
        </div>

        {/* Grouping Pills (Daily, Weekly, Monthly) */}
        <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200/70">
          {(['daily', 'weekly', 'monthly'] as const).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGrouping(g)}
              className={`px-3 py-1 rounded-lg text-xs font-bold capitalize transition-all ${
                grouping === g
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Export CSV button */}
        <button
          type="button"
          onClick={onExportCSV}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 hover:text-slate-950 bg-slate-50 hover:bg-slate-100 rounded-xl border border-slate-200/80 transition-all cursor-pointer"
          title="Export analytics time-series to CSV"
        >
          <Download className="w-3.5 h-3.5 text-slate-500" />
          <span>Export CSV</span>
        </button>

        {/* Live Refresh button */}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center justify-center p-2 rounded-xl text-slate-600 hover:text-slate-950 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 transition-all cursor-pointer disabled:opacity-50"
          title="Refresh analytics data"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#8BE600]' : ''}`} />
        </button>
      </div>
    </div>
  );
}
