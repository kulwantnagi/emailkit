'use client';

import React, { useState, useEffect } from 'react';
import {
  Hourglass,
  Mail,
  Filter as FilterIcon,
  FlaskConical,
  ListTree,
  UserPlus,
  UserMinus,
  Globe,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { CanvasNodeType } from './types';

interface NodePaletteProps {
  onAddNode: (type: CanvasNodeType) => void;
}

export const PALETTE_ITEMS: {
  type: CanvasNodeType;
  label: string;
  icon: React.ElementType;
  color: string;
  borderColor: string;
}[] = [
  {
    type: 'DELAY',
    label: 'Delay',
    icon: Hourglass,
    color: 'text-amber-500',
    borderColor: 'border-slate-200 hover:border-amber-400',
  },
  {
    type: 'EMAIL',
    label: 'Email',
    icon: Mail,
    color: 'text-sky-500',
    borderColor: 'border-slate-200 hover:border-sky-400',
  },
  {
    type: 'FILTER',
    label: 'Filter',
    icon: FilterIcon,
    color: 'text-pink-500',
    borderColor: 'border-slate-200 hover:border-pink-400',
  },
  {
    type: 'AB_TEST',
    label: 'A/B Test',
    icon: FlaskConical,
    color: 'text-blue-600',
    borderColor: 'border-slate-200 hover:border-blue-400',
  },
  {
    type: 'LIST_STATUS',
    label: 'List Status',
    icon: ListTree,
    color: 'text-emerald-500',
    borderColor: 'border-slate-200 hover:border-emerald-400',
  },
  {
    type: 'ADD_TO_LIST',
    label: 'Add to List',
    icon: UserPlus,
    color: 'text-teal-500',
    borderColor: 'border-slate-200 hover:border-teal-400',
  },
  {
    type: 'REMOVE_FROM_LIST',
    label: 'Remove from List',
    icon: UserMinus,
    color: 'text-orange-500',
    borderColor: 'border-slate-200 hover:border-orange-400',
  },
  {
    type: 'WEBHOOK',
    label: 'Webhook',
    icon: Globe,
    color: 'text-purple-600',
    borderColor: 'border-slate-200 hover:border-purple-400',
  },
];

export function NodePalette({ onAddNode }: NodePaletteProps) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setCollapsed(true);
    }
  }, []);

  const handleDragStart = (e: React.DragEvent, type: CanvasNodeType) => {
    e.dataTransfer.setData('application/json', JSON.stringify({ type }));
    e.dataTransfer.setData('text/plain', type);
    e.dataTransfer.setData('text', type);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside
      className={`${
        collapsed ? 'w-14' : 'w-52'
      } shrink-0 bg-white border-r border-slate-200/80 p-3 select-none flex flex-col z-10 transition-all duration-200 ease-in-out`}
    >
      {/* Header with Collapse / Expand Toggle */}
      <div className="flex items-center justify-between mb-3 px-1">
        {!collapsed && (
          <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            NODES
          </span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className={`p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors ${
            collapsed ? 'mx-auto' : ''
          }`}
          title={collapsed ? 'Expand Nodes Palette' : 'Collapse Nodes Palette'}
        >
          {collapsed ? (
            <ChevronRight className="w-3.5 h-3.5" />
          ) : (
            <ChevronLeft className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Nodes List */}
      <div className="space-y-1.5 flex-1 overflow-y-auto">
        {PALETTE_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.type}
              draggable
              onDragStart={(e) => handleDragStart(e, item.type)}
              onClick={() => onAddNode(item.type)}
              role="button"
              tabIndex={0}
              className={`flex items-center ${
                collapsed ? 'justify-center p-2' : 'gap-2.5 px-3 py-2'
              } bg-white hover:bg-slate-50 rounded-xl border ${
                item.borderColor
              } shadow-2xs cursor-grab active:cursor-grabbing hover:shadow-xs transition-all group`}
              title={`${item.label} (Click or drag)`}
            >
              <div
                className={`p-1 rounded-lg transition-transform group-hover:scale-110 ${item.color}`}
              >
                <Icon className="w-4 h-4 shrink-0" />
              </div>
              {!collapsed && (
                <span className="text-xs font-semibold text-slate-700 group-hover:text-slate-900 truncate">
                  {item.label}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {!collapsed && (
        <div className="pt-3 text-[10px] text-slate-400 text-center leading-normal border-t border-slate-100 mt-2">
          Drag or click to add node
        </div>
      )}
    </aside>
  );
}
