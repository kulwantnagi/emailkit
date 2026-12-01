'use client';

import React from 'react';
import { Plus, Minus, Maximize2, LayoutGrid } from 'lucide-react';

interface CanvasToolbarProps {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onAutoLayout: () => void;
}

export function CanvasToolbar({
  zoom,
  onZoomIn,
  onZoomOut,
  onResetView,
  onAutoLayout,
}: CanvasToolbarProps) {
  return (
    <div className="absolute top-6 left-6 z-10 flex flex-col bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden select-none">
      <button
        type="button"
        onClick={onZoomIn}
        className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors border-b border-slate-100"
        title="Zoom In (+)"
      >
        <Plus className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onZoomOut}
        className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors border-b border-slate-100"
        title="Zoom Out (-)"
      >
        <Minus className="w-4 h-4" />
      </button>

      <button
        type="button"
        onClick={onResetView}
        className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors border-b border-slate-100"
        title="Fit View / Reset"
      >
        <Maximize2 className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onAutoLayout}
        className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
        title="Auto Layout"
      >
        <LayoutGrid className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
