'use client';

import React from 'react';
import {
  Zap,
  Hourglass,
  Mail,
  Filter as FilterIcon,
  FlaskConical,
  ListTree,
  UserPlus,
  UserMinus,
  Globe,
  Trash2,
  Plus,
  X,
} from 'lucide-react';
import { CanvasNodeData, CanvasNodeType } from './types';
import { NODE_DEFINITIONS, isBranchNode as isBranch } from '@/lib/workflows/graph';

export type NodeSide = 'top' | 'bottom' | 'left' | 'right' | string;

interface CanvasNodeProps {
  node: CanvasNodeData;
  isSelected: boolean;
  onSelect: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  onStartConnection?: (fromNodeId: string, side: NodeSide) => void;
  onEndConnection?: (toNodeId: string, side: NodeSide) => void;
  onDisconnectSide?: (nodeId: string, side: NodeSide) => void;
  connectedSides?: Record<string, boolean | undefined>;
  onQuickAdd?: (fromNodeId: string, fromPortId: string) => void;
  onMouseDown: (e: React.MouseEvent, nodeId: string) => void;
  isConnecting?: boolean;
}

export function getNodeVisuals(type: CanvasNodeType) {
  switch (type) {
    case 'TRIGGER':
      return {
        icon: Zap,
        color: 'text-emerald-500',
        defaultTitle: 'Trigger',
      };
    case 'DELAY':
      return {
        icon: Hourglass,
        color: 'text-amber-500',
        defaultTitle: 'Delay',
      };
    case 'EMAIL':
      return {
        icon: Mail,
        color: 'text-sky-500',
        defaultTitle: 'Email',
      };
    case 'FILTER':
      return {
        icon: FilterIcon,
        color: 'text-pink-500',
        defaultTitle: 'Filter',
      };
    case 'AB_TEST':
      return {
        icon: FlaskConical,
        color: 'text-blue-600',
        defaultTitle: 'A/B Test',
      };
    case 'LIST_STATUS':
      return {
        icon: ListTree,
        color: 'text-emerald-500',
        defaultTitle: 'List Status',
      };
    case 'ADD_TO_LIST':
      return {
        icon: UserPlus,
        color: 'text-indigo-600',
        defaultTitle: 'Add to List',
      };
    case 'REMOVE_FROM_LIST':
      return {
        icon: UserMinus,
        color: 'text-orange-500',
        defaultTitle: 'Remove from List',
      };
    case 'WEBHOOK':
      return {
        icon: Globe,
        color: 'text-purple-600',
        defaultTitle: 'Webhook',
      };
    default:
      return {
        icon: Zap,
        color: 'text-slate-600',
        defaultTitle: 'Node',
      };
  }
}

export function CanvasNode({
  node,
  isSelected,
  onSelect,
  onDelete,
  onStartConnection,
  onEndConnection,
  onDisconnectSide,
  connectedSides,
  onQuickAdd,
  onMouseDown,
  isConnecting,
}: CanvasNodeProps) {
  const visuals = getNodeVisuals(node.type);
  const Icon = visuals.icon;

  // Derive dynamic subtitle
  let subtitle = '';
  if (node.type === 'EMAIL') {
    subtitle = node.config.templateName
      ? `Template: ${node.config.templateName}`
      : node.config.emailSubject || node.subtitle || 'Configure email';
  } else if (node.type === 'TRIGGER') {
    subtitle = node.config.triggerType ? `Event: ${node.config.triggerType}` : (node.subtitle || 'Configure');
  } else if (node.type === 'ADD_TO_LIST') {
    subtitle = node.config.listName ? `Add to ${node.config.listName}` : (node.subtitle || 'Configure');
  } else if (node.type === 'REMOVE_FROM_LIST') {
    subtitle = node.config.listName ? `Remove from ${node.config.listName}` : (node.subtitle || 'Configure');
  } else if (node.type === 'DELAY') {
    subtitle = node.config.delayAmount
      ? `Wait ${node.config.delayAmount} ${node.config.delayUnit || 'days'}`
      : (node.subtitle || 'Wait 1 days');
  } else if (node.type === 'LIST_STATUS') {
    subtitle = node.config.listName || node.subtitle || 'Select a list';
  } else if (node.type === 'FILTER') {
    subtitle = node.config.filterField ? '1 condition' : (node.subtitle || '0 conditions');
  } else if (node.type === 'AB_TEST') {
    subtitle = `Split ${node.config.splitPercent || 50}% / ${100 - (node.config.splitPercent || 50)}%`;
  } else if (node.type === 'WEBHOOK') {
    subtitle = node.config.webhookUrl ? 'Configured' : (node.subtitle || 'Configure endpoint');
  } else {
    subtitle = node.subtitle || 'Configure';
  }

  const isConfigured =
    (node.type === 'TRIGGER' && !!node.config.triggerType) ||
    (node.type === 'ADD_TO_LIST' && !!node.config.listId) ||
    (node.type === 'EMAIL' && (!!node.config.emailSubject || !!node.config.templateId)) ||
    (node.type === 'LIST_STATUS' && !!node.config.listId);

  const isBranchNode = isBranch(node.type);

  return (
    <div
      style={{
        transform: `translate(${node.x}px, ${node.y}px)`,
        position: 'absolute',
      }}
      className="group cursor-move select-none"
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        onMouseDown(e, node.id);
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (isConnecting) {
          onEndConnection?.(node.id, 'top');
        } else {
          onSelect(node.id);
        }
      }}
      onMouseUp={() => {
        if (isConnecting) {
          onEndConnection?.(node.id, 'top');
        }
      }}
    >
      {/* Node Card Container */}
      <div
        className={`relative w-64 bg-white rounded-2xl border transition-all duration-150 p-4 ${
          isSelected
            ? 'border-purple-400 ring-2 ring-purple-500/80 shadow-lg'
            : 'border-slate-200/90 shadow-xs hover:border-slate-300 hover:shadow-sm'
        } ${isConnecting ? 'hover:ring-2 hover:ring-purple-400/60' : ''}`}
      >
        {/* ======================================================== */}
        {/* CONNECTION DOTS ON CARD SIDES WITH HOVER DELETE ICONS */}
        {/* ======================================================== */}
        {(isBranchNode ? (['top'] as const) : (['top', 'bottom', 'left', 'right'] as const)).map((side) => {
          const isConnected = !!connectedSides?.[side];

          const posClasses = {
            top: 'absolute -top-3 left-1/2 -translate-x-1/2',
            bottom: 'absolute -bottom-3 left-1/2 -translate-x-1/2',
            left: 'absolute -left-3 top-1/2 -translate-y-1/2',
            right: 'absolute -right-3 top-1/2 -translate-y-1/2',
          }[side];

          return (
            <div
              key={side}
              className={`${posClasses} w-6 h-6 flex items-center justify-center z-30 group/dot select-none`}
              onClick={(e) => {
                e.stopPropagation();
                if (isConnecting) {
                  onEndConnection?.(node.id, side);
                } else if (isConnected) {
                  onDisconnectSide?.(node.id, side);
                } else {
                  onStartConnection?.(node.id, side);
                }
              }}
              onMouseDown={(e) => {
                e.stopPropagation();
                if (!isConnected && !isConnecting) {
                  onStartConnection?.(node.id, side);
                }
              }}
              onMouseUp={(e) => {
                e.stopPropagation();
                if (isConnecting) {
                  onEndConnection?.(node.id, side);
                }
              }}
            >
              {isConnecting ? (
                <div
                  title={`Connect to ${side}`}
                  className="w-3.5 h-3.5 rounded-full border-2 bg-white border-purple-500 hover:bg-purple-600 hover:scale-130 transition-transform cursor-pointer shadow-xs"
                />
              ) : isConnected ? (
                <div
                  title="Click to delete connection"
                  className="relative flex items-center justify-center"
                >
                  {/* Default state: connected purple dot */}
                  <div className="w-3.5 h-3.5 rounded-full bg-purple-600 border-2 border-purple-700 shadow-xs group-hover/dot:hidden transition-transform" />
                  {/* Hover state: Delete icon button */}
                  <div
                    className="hidden group-hover/dot:flex items-center justify-center w-5 h-5 rounded-full bg-rose-500 hover:bg-rose-600 text-white shadow-md hover:scale-115 transition-transform cursor-pointer animate-in fade-in zoom-in-75 duration-100"
                    title="Delete connection"
                  >
                    <X className="w-3 h-3 stroke-[3]" />
                  </div>
                </div>
              ) : (
                <div
                  title={`Connect ${side}`}
                  className="w-3.5 h-3.5 rounded-full border-2 bg-white border-purple-500 hover:bg-purple-600 hover:scale-130 transition-transform cursor-crosshair shadow-xs"
                />
              )}
            </div>
          );
        })}

        {/* Header: Icon & Title */}
        <div className="flex items-center gap-2 mb-1.5">
          <Icon className={`w-4 h-4 shrink-0 ${visuals.color}`} />
          <h4 className="text-xs font-bold text-slate-800 tracking-tight truncate">
            {node.title || visuals.defaultTitle}
          </h4>
        </div>

        {/* Subtitle / Status (NO internal blue dot) */}
        <div className="text-[11px] truncate">
          <span
            className={
              isConfigured
                ? 'text-slate-600 font-medium'
                : subtitle === '0 conditions'
                ? 'text-slate-400 font-medium'
                : 'text-amber-600 font-medium'
            }
          >
            {subtitle}
          </span>
        </div>

        {/* Branch Outputs (Yes/No for Filter, A/B for A/B Test, List Status) */}
        {isBranchNode ? (
          <div
            className={`mt-3 pt-2.5 border-t border-slate-100 grid ${
              NODE_DEFINITIONS[node.type].outputPorts.length > 2
                ? 'grid-cols-3 gap-1.5'
                : 'grid-cols-2 gap-2'
            }`}
          >
            {NODE_DEFINITIONS[node.type].outputPorts.map((port) => {
              const isConnected = !!connectedSides?.[port.id];
              const isYes = port.label === 'Yes';
              const isNo = port.label === 'No';
              const isA = port.label === 'A';
              const isB = port.label === 'B';
              const isActive = port.label === 'Active';
              const isNonActive = port.label === 'Non-Active';

              const badgeStyle =
                isYes || isActive
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : isNo
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : isA
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  : isB
                  ? 'bg-purple-50 text-purple-700 border-purple-200'
                  : isNonActive
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-slate-50 text-slate-700 border-slate-200';

              const displayLabel =
                isA && node.config.splitPercent !== undefined
                  ? `A · ${node.config.splitPercent}%`
                  : isB && node.config.splitPercent !== undefined
                  ? `B · ${100 - node.config.splitPercent}%`
                  : port.label;

              return (
                <div
                  key={port.id}
                  className="flex flex-col items-center justify-between p-2 rounded-xl bg-slate-50/80 border border-slate-100 hover:border-slate-200 transition-colors"
                >
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${badgeStyle} shadow-2xs whitespace-nowrap`}
                  >
                    {displayLabel}
                  </span>

                  <div className="mt-2 flex items-center justify-center gap-1.5">
                    {/* Dedicated Branch Connection Dot */}
                    <div
                      className="w-5 h-5 flex items-center justify-center cursor-pointer group/dot select-none"
                      title={isConnected ? `Click to disconnect ${port.label}` : `Drag connection from ${port.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isConnected) {
                          onDisconnectSide?.(node.id, port.id);
                        } else {
                          onStartConnection?.(node.id, port.id);
                        }
                      }}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        if (!isConnected && !isConnecting) {
                          onStartConnection?.(node.id, port.id);
                        }
                      }}
                    >
                      {isConnected ? (
                        <div className="relative flex items-center justify-center">
                          <div
                            className={`w-3.5 h-3.5 rounded-full border-2 border-white shadow-xs ${
                              isYes || isActive
                                ? 'bg-emerald-600'
                                : isNo
                                ? 'bg-rose-600'
                                : isA
                                ? 'bg-indigo-600'
                                : 'bg-purple-600'
                            } group-hover/dot:hidden transition-transform`}
                          />
                          <div
                            className="hidden group-hover/dot:flex items-center justify-center w-5 h-5 rounded-full bg-rose-500 text-white shadow-md hover:scale-110 transition-transform"
                            title={`Disconnect ${port.label}`}
                          >
                            <X className="w-3 h-3 stroke-[3]" />
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`w-3.5 h-3.5 rounded-full border-2 bg-white shadow-xs hover:scale-125 transition-transform ${
                            isYes || isActive
                              ? 'border-emerald-500 hover:bg-emerald-600'
                              : isNo
                              ? 'border-rose-500 hover:bg-rose-600'
                              : isA
                              ? 'border-indigo-500 hover:bg-indigo-600'
                              : 'border-purple-500 hover:bg-purple-600'
                          }`}
                        />
                      )}
                    </div>

                    {/* Quick Add "+" Button under this specific branch */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickAdd?.(node.id, port.id);
                      }}
                      className="w-5 h-5 rounded-full bg-slate-200 hover:bg-purple-600 text-slate-700 hover:text-white flex items-center justify-center shadow-2xs hover:scale-115 active:scale-95 transition-all"
                      title={`Add step after ${port.label}`}
                    >
                      <Plus className="w-3 h-3 stroke-[2.5]" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Linear node: single Purple Circular Quick-Add "+" Button */
          <div className="mt-2 pt-1 flex justify-center">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickAdd?.(node.id, 'bottom');
              }}
              className="w-5 h-5 rounded-full bg-purple-600 hover:bg-purple-700 text-white flex items-center justify-center shadow-xs hover:scale-115 active:scale-95 transition-transform"
              title="Quick add next step"
            >
              <Plus className="w-3 h-3 stroke-[2.5]" />
            </button>
          </div>
        )}
      </div>

      {/* Floating Delete Button When Selected */}
      {isSelected && node.type !== 'TRIGGER' && (
        <button
          type="button"
          onMouseDown={(e) => {
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onDelete(node.id);
          }}
          className="absolute -right-9 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-300 hover:bg-rose-50 transition-all shadow-sm z-30 cursor-pointer pointer-events-auto"
          title="Delete Node"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
