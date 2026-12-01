'use client';

import React from 'react';
import { CanvasNodeData } from './types';

interface MinimapProps {
  nodes: CanvasNodeData[];
  selectedNodeId: string | null;
}

export function Minimap({ nodes, selectedNodeId }: MinimapProps) {
  if (nodes.length === 0) return null;

  // Compute bounding box
  const minX = Math.min(...nodes.map((n) => n.x), 0);
  const maxX = Math.max(...nodes.map((n) => n.x + 240), 800);
  const minY = Math.min(...nodes.map((n) => n.y), 0);
  const maxY = Math.max(...nodes.map((n) => n.y + 120), 600);

  const width = maxX - minX + 100;
  const height = maxY - minY + 100;

  const mapWidth = 140;
  const mapHeight = 90;
  const scale = Math.min(mapWidth / width, mapHeight / height);

  return (
    <div className="absolute bottom-6 left-6 z-10 w-36 h-28 bg-white/95 backdrop-blur-xs rounded-xl border border-slate-200/90 shadow-sm p-2.5 flex flex-col pointer-events-none select-none">
      <div className="text-[10px] font-semibold text-slate-400 mb-1">
        Minimap
      </div>
      <div className="flex-1 relative w-full h-full bg-slate-50/70 rounded-lg overflow-hidden border border-slate-100">
        {nodes.map((node) => {
          const left = (node.x - minX + 50) * scale;
          const top = (node.y - minY + 50) * scale;
          const nodeW = Math.max(240 * scale, 16);
          const nodeH = Math.max(100 * scale, 8);
          const isSelected = node.id === selectedNodeId;

          return (
            <div
              key={node.id}
              style={{
                left: `${left}px`,
                top: `${top}px`,
                width: `${nodeW}px`,
                height: `${nodeH}px`,
              }}
              className={`absolute rounded-xs transition-colors ${
                isSelected
                  ? 'bg-purple-500 ring-1 ring-purple-600'
                  : 'bg-slate-300'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
