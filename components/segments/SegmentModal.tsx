'use client';

import React, { useState, useEffect } from 'react';
import { toast } from '@/lib/ui/feedback';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import {
  X,
  Layers,
  Plus,
  Trash2,
  Users,
  Loader2,
  Sparkles,
  Tag as TagIcon,
  Calendar,
  ShieldCheck,
  HelpCircle,
} from 'lucide-react';
import { FilterGroup, FilterCriterion, KitSegmentConfig } from '@/lib/segments/resolver';

interface SegmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (segment: any) => void;
  initialSegment?: {
    id: string;
    name: string;
    description?: string | null;
    filterConfig: any;
  } | null;
  availableTags: Array<{ id: string; name: string; color: string }>;
}

export function SegmentModal({
  isOpen,
  onClose,
  onSaved,
  initialSegment,
  availableTags,
}: SegmentModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  // Default initial filter group
  const [groups, setGroups] = useState<FilterGroup[]>([
    {
      id: 'grp_1',
      mode: 'all',
      criteria: [
        {
          id: 'crit_1',
          type: 'status',
          operator: 'is',
          value: 'SUBSCRIBED',
        },
      ],
    },
  ]);

  const [facets, setFacets] = useState<{ countries: Array<{ value: string; count: number }>; sources: Array<{ value: string; count: number }> }>({
    countries: [],
    sources: [],
  });

  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/contacts/facets')
      .then((r) => r.json())
      .then((d) => d.success && setFacets({ countries: d.countries, sources: d.sources }))
      .catch(() => {});
  }, [isOpen]);

  const [liveCount, setLiveCount] = useState<number | null>(null);
  const [previewContacts, setPreviewContacts] = useState<any[]>([]);
  const [calculating, setCalculating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Parse initial segment if editing
  useEffect(() => {
    if (initialSegment) {
      setName(initialSegment.name);
      setDescription(initialSegment.description || '');

      const cfg = initialSegment.filterConfig as KitSegmentConfig;
      if (Array.isArray(cfg?.groups) && cfg.groups.length > 0) {
        setGroups(
          cfg.groups.map((g, idx) => ({
            ...g,
            id: g.id || `grp_${idx + 1}`,
            criteria: g.criteria.map((c, cIdx) => ({
              ...c,
              id: c.id || `crit_${idx + 1}_${cIdx + 1}`,
            })),
          }))
        );
      } else {
        // Convert legacy flat config to modern group
        const critList: FilterCriterion[] = [];
        if (cfg?.status) {
          critList.push({
            id: 'c_status',
            type: 'status',
            operator: 'is',
            value: cfg.status,
          });
        }
        if (Array.isArray(cfg?.tagIds) && cfg.tagIds.length > 0) {
          critList.push({
            id: 'c_tags',
            type: 'tag',
            operator: 'is',
            tagIds: cfg.tagIds,
            tagMode: cfg.tagMatchingMode || 'ANY',
          });
        }
        if (Array.isArray(cfg?.excludedTagIds) && cfg.excludedTagIds.length > 0) {
          critList.push({
            id: 'c_ex_tags',
            type: 'tag',
            operator: 'is_not',
            tagIds: cfg.excludedTagIds,
          });
        }
        if (cfg?.subscribedWithinDays) {
          critList.push({
            id: 'c_days',
            type: 'date',
            operator: 'within_days',
            value: cfg.subscribedWithinDays,
          });
        }

        setGroups([
          {
            id: 'grp_legacy',
            mode: 'all',
            criteria:
              critList.length > 0
                ? critList
                : [{ id: 'crit_default', type: 'status', operator: 'is', value: 'SUBSCRIBED' }],
          },
        ]);
      }
    } else {
      setName('');
      setDescription('');
      setGroups([
        {
          id: 'grp_1',
          mode: 'all',
          criteria: [
            {
              id: 'crit_1',
              type: 'status',
              operator: 'is',
              value: 'SUBSCRIBED',
            },
          ],
        },
      ]);
    }
    setError(null);
  }, [initialSegment, isOpen]);

  // Live calculation debounce effect
  useEffect(() => {
    if (!isOpen) return;

    const timer = setTimeout(async () => {
      setCalculating(true);
      try {
        const payloadConfig: KitSegmentConfig = {
          groups,
        };

        const res = await fetch('/api/segments/preview-count', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filterConfig: payloadConfig }),
        });

        const data = await res.json();
        if (data.success) {
          setLiveCount(data.recipientCount ?? 0);
          setPreviewContacts(data.previewContacts || []);
        }
      } catch (err) {
        console.error('Error previewing segment count:', err);
      } finally {
        setCalculating(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [groups, isOpen]);

  // Group helpers
  const addGroup = () => {
    setGroups([
      ...groups,
      {
        id: `grp_${Date.now()}`,
        mode: 'all',
        criteria: [
          {
            id: `crit_${Date.now()}`,
            type: 'tag',
            operator: 'is',
            tagIds: availableTags.length > 0 ? [availableTags[0].id] : [],
            tagMode: 'ANY',
          },
        ],
      },
    ]);
  };

  const removeGroup = (groupId: string) => {
    if (groups.length <= 1) {
      toast.warning('A segment must contain at least one filter group');
      return;
    }
    setGroups(groups.filter((g) => g.id !== groupId));
  };

  const updateGroupMode = (groupId: string, mode: 'any' | 'all' | 'none') => {
    setGroups(
      groups.map((g) => (g.id === groupId ? { ...g, mode } : g))
    );
  };

  // Criteria helpers
  const addCriterion = (groupId: string, type: 'tag' | 'date' | 'status') => {
    let newCrit: FilterCriterion;
    if (type === 'tag') {
      newCrit = {
        id: `crit_${Date.now()}`,
        type: 'tag',
        operator: 'is',
        tagIds: availableTags.length > 0 ? [availableTags[0].id] : [],
        tagMode: 'ANY',
      };
    } else if (type === 'date') {
      newCrit = {
        id: `crit_${Date.now()}`,
        type: 'date',
        operator: 'within_days',
        value: 30,
      };
    } else {
      newCrit = {
        id: `crit_${Date.now()}`,
        type: 'status',
        operator: 'is',
        value: 'SUBSCRIBED',
      };
    }

    setGroups(
      groups.map((g) =>
        g.id === groupId ? { ...g, criteria: [...g.criteria, newCrit] } : g
      )
    );
  };

  const removeCriterion = (groupId: string, critId: string) => {
    setGroups(
      groups.map((g) => {
        if (g.id !== groupId) return g;
        const filtered = g.criteria.filter((c) => c.id !== critId);
        return { ...g, criteria: filtered };
      })
    );
  };

  const updateCriterion = (groupId: string, critId: string, updates: Partial<FilterCriterion>) => {
    setGroups(
      groups.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          criteria: g.criteria.map((c) => (c.id === critId ? { ...c, ...updates } : c)),
        };
      })
    );
  };

  const handleToggleTag = (groupId: string, critId: string, tagId: string) => {
    const group = groups.find((g) => g.id === groupId);
    const criterion = group?.criteria.find((c) => c.id === critId);
    if (!criterion) return;

    const currentTagIds = criterion.tagIds || [];
    const exists = currentTagIds.includes(tagId);
    const newTagIds = exists
      ? currentTagIds.filter((id) => id !== tagId)
      : [...currentTagIds, tagId];

    updateCriterion(groupId, critId, { tagIds: newTagIds });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please provide a segment name');
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const payloadConfig: KitSegmentConfig = {
        groups,
      };

      const url = initialSegment ? `/api/segments/${initialSegment.id}` : '/api/segments';
      const method = initialSegment ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          filterConfig: payloadConfig,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to save segment');
      }

      onSaved(data.data);
      onClose();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      dismissible={!isSaving}
      title={initialSegment ? 'Edit segment' : 'Create new segment'}
      description="Fluid, auto-updating group of subscribers based on filter criteria"
      icon={<Layers />}
      size="xl"
    >
      <form onSubmit={handleSubmit} className="modal-form">
        <ModalBody className="space-y-6">
          {error && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              {error}
            </div>
          )}

          {/* Segment Name & Description */}
          <div className="space-y-3">
            <div>
              <label htmlFor="segment-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Segment Name
              </label>
              <input
                id="segment-name"
                type="text"
                required
                placeholder="e.g. Active Newsletter Readers, Webinar Leads (Non-Buyers)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 focus:bg-white transition-all text-slate-800 font-medium"
                autoFocus
              />
            </div>
            <div>
              <label htmlFor="segment-description" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Description (Optional)
              </label>
              <input
                id="segment-description"
                type="text"
                placeholder="Brief note about the audience purpose"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 focus:bg-white text-slate-700"
              />
            </div>
          </div>

          {/* Filter Groups */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-purple-600" aria-hidden="true" />
                Filter Criteria
              </h3>
              <button
                type="button"
                onClick={addGroup}
                className="text-xs text-purple-600 hover:text-purple-700 font-semibold flex items-center gap-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Filter Group
              </button>
            </div>

            {groups.map((group, groupIdx) => (
              <div
                key={group.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4"
              >
                {/* Group Header: Kit's "Matching [any | all | none] of the following" */}
                <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-700 flex-wrap">
                    {groupIdx > 0 && (
                      <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-700 font-bold uppercase text-[10px]">
                        AND
                      </span>
                    )}
                    <span>Subscribers matching</span>
                    <select
                      aria-label="Match mode"
                      value={group.mode}
                      onChange={(e) =>
                        updateGroupMode(group.id!, e.target.value as 'any' | 'all' | 'none')
                      }
                      className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-purple-700 shadow-sm focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                    >
                      <option value="all">ALL</option>
                      <option value="any">ANY</option>
                      <option value="none">NONE (Exclude)</option>
                    </select>
                    <span>of the following:</span>
                  </div>

                  {groups.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeGroup(group.id!)}
                      className="text-slate-400 hover:text-rose-600 transition-colors p-1"
                      title="Remove filter group"
                      aria-label="Remove filter group"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {/* Criteria Rows */}
                <div className="space-y-3">
                  {group.criteria.map((crit) => (
                    <div
                      key={crit.id}
                      className="p-3 bg-white border border-slate-200/80 rounded-xl space-y-2 shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {/* Criterion Type */}
                          <select
                            aria-label="Filter type"
                            value={crit.type}
                            onChange={(e) => {
                              const newType = e.target.value as FilterCriterion['type'];
                              if (newType === 'country' || newType === 'source') {
                                updateCriterion(group.id!, crit.id!, {
                                  type: newType,
                                  operator: 'is',
                                  values: [],
                                  tagIds: undefined,
                                  value: undefined,
                                });
                              } else if (newType === 'activity') {
                                updateCriterion(group.id!, crit.id!, {
                                  type: 'activity',
                                  operator: 'within_days',
                                  value: 90,
                                });
                              } else if (newType === 'tag') {
                                updateCriterion(group.id!, crit.id!, {
                                  type: 'tag',
                                  operator: 'is',
                                  tagIds: availableTags.length > 0 ? [availableTags[0].id] : [],
                                  tagMode: 'ANY',
                                });
                              } else if (newType === 'date') {
                                updateCriterion(group.id!, crit.id!, {
                                  type: 'date',
                                  operator: 'within_days',
                                  value: 30,
                                });
                              } else {
                                updateCriterion(group.id!, crit.id!, {
                                  type: 'status',
                                  operator: 'is',
                                  value: 'SUBSCRIBED',
                                });
                              }
                            }}
                            className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                          >
                            <option value="tag">🏷️ Tag</option>
                            <option value="date">📅 Subscribed Date</option>
                            <option value="status">🟢 Subscriber Status</option>
                            <option value="activity">⚡ Last Activity</option>
                            <option value="country">🌍 Country</option>
                            <option value="source">🧭 Source</option>
                          </select>

                          {(crit.type === 'country' || crit.type === 'source') && (
                            <select
                              aria-label="Condition"
                              value={crit.operator}
                              onChange={(e) =>
                                updateCriterion(group.id!, crit.id!, {
                                  operator: e.target.value as 'is' | 'is_not',
                                })
                              }
                              className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                            >
                              <option value="is">is any of</option>
                              <option value="is_not">is none of</option>
                            </select>
                          )}

                          {crit.type === 'activity' && (
                            <select
                              aria-label="Condition"
                              value={crit.operator}
                              onChange={(e) =>
                                updateCriterion(group.id!, crit.id!, {
                                  operator: e.target.value as 'within_days' | 'not_within_days',
                                })
                              }
                              className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                            >
                              <option value="within_days">opened or clicked in the last</option>
                              <option value="not_within_days">has NOT opened or clicked in the last</option>
                            </select>
                          )}

                          {/* Operator */}
                          {crit.type === 'tag' && (
                            <select
                              aria-label="Condition"
                              value={crit.operator}
                              onChange={(e) =>
                                updateCriterion(group.id!, crit.id!, {
                                  operator: e.target.value as 'is' | 'is_not',
                                })
                              }
                              className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                            >
                              <option value="is">is subscribed to</option>
                              <option value="is_not">is NOT subscribed to</option>
                            </select>
                          )}

                          {crit.type === 'date' && (
                            <select
                              aria-label="Condition"
                              value={crit.operator}
                              onChange={(e) =>
                                updateCriterion(group.id!, crit.id!, {
                                  operator: e.target.value as
                                    | 'within_days'
                                    | 'before_date'
                                    | 'after_date',
                                })
                              }
                              className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                            >
                              <option value="within_days">within the last (days)</option>
                              <option value="after_date">after date</option>
                              <option value="before_date">before date</option>
                            </select>
                          )}

                          {crit.type === 'status' && (
                            <select
                              aria-label="Condition"
                              value={crit.operator}
                              onChange={(e) =>
                                updateCriterion(group.id!, crit.id!, {
                                  operator: e.target.value as 'is' | 'is_not',
                                })
                              }
                              className="px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                            >
                              <option value="is">is</option>
                              <option value="is_not">is not</option>
                            </select>
                          )}
                        </div>

                        {group.criteria.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeCriterion(group.id!, crit.id!)}
                            className="text-slate-400 hover:text-rose-500 transition-colors p-1"
                            aria-label="Remove filter"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {/* Criterion Values */}
                      {crit.type === 'tag' && (
                        <div className="pt-1">
                          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1.5 bg-slate-50 rounded-lg border border-slate-100">
                            {availableTags.length === 0 ? (
                              <p className="text-xs text-slate-400 italic">No tags created yet.</p>
                            ) : (
                              availableTags.map((tag) => {
                                const selected = (crit.tagIds || []).includes(tag.id);
                                return (
                                  <button
                                    type="button"
                                    key={tag.id}
                                    onClick={() => handleToggleTag(group.id!, crit.id!, tag.id)}
                                    aria-pressed={selected}
                                    className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all ${
                                      selected
                                        ? 'bg-purple-600 text-white shadow-xs'
                                        : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                                    }`}
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="w-2 h-2 rounded-full"
                                      style={{ backgroundColor: selected ? '#fff' : tag.color }}
                                    />
                                    {tag.name}
                                  </button>
                                );
                              })
                            )}
                          </div>
                          {crit.tagIds && crit.tagIds.length > 1 && (
                            <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500">
                              <span>Match subscribers with:</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCriterion(group.id!, crit.id!, { tagMode: 'ANY' })
                                }
                                aria-pressed={crit.tagMode !== 'ALL'}
                                className={`px-2 py-0.5 rounded font-medium ${
                                  crit.tagMode !== 'ALL'
                                    ? 'bg-purple-100 text-purple-700 font-bold'
                                    : 'text-slate-500 hover:text-slate-700'
                                }`}
                              >
                                ANY of these tags
                              </button>
                              <span>|</span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCriterion(group.id!, crit.id!, { tagMode: 'ALL' })
                                }
                                aria-pressed={crit.tagMode === 'ALL'}
                                className={`px-2 py-0.5 rounded font-medium ${
                                  crit.tagMode === 'ALL'
                                    ? 'bg-purple-100 text-purple-700 font-bold'
                                    : 'text-slate-500 hover:text-slate-700'
                                }`}
                              >
                                ALL of these tags
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {crit.type === 'date' && (
                        <div className="pt-1">
                          {crit.operator === 'within_days' ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                aria-label="Number of days"
                                min="1"
                                max="3650"
                                value={crit.value || 30}
                                onChange={(e) =>
                                  updateCriterion(group.id!, crit.id!, {
                                    value: Number(e.target.value),
                                  })
                                }
                                className="w-24 px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs"
                              />
                              <span className="text-xs text-slate-500">days</span>
                            </div>
                          ) : (
                            <input
                              type="date"
                              aria-label="Date"
                              value={String(crit.value || '')}
                              onChange={(e) =>
                                updateCriterion(group.id!, crit.id!, { value: e.target.value })
                              }
                              className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs"
                            />
                          )}
                        </div>
                      )}

                      {(crit.type === 'country' || crit.type === 'source') && (
                        <div className="pt-1">
                          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1.5 bg-slate-50 rounded-lg border border-slate-100">
                            {(crit.type === 'country' ? facets.countries : facets.sources).length === 0 ? (
                              <p className="text-xs text-slate-400 italic">
                                No {crit.type === 'country' ? 'countries' : 'sources'} recorded yet.
                              </p>
                            ) : (
                              (crit.type === 'country' ? facets.countries : facets.sources).map((opt) => {
                                const selected = (crit.values || []).includes(opt.value);
                                return (
                                  <button
                                    type="button"
                                    key={opt.value}
                                    onClick={() =>
                                      updateCriterion(group.id!, crit.id!, {
                                        values: selected
                                          ? (crit.values || []).filter((v) => v !== opt.value)
                                          : [...(crit.values || []), opt.value],
                                      })
                                    }
                                    aria-pressed={selected}
                                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                                      selected
                                        ? 'bg-purple-600 text-white shadow-xs'
                                        : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300'
                                    }`}
                                  >
                                    {opt.value} <span className={selected ? 'text-white/70' : 'text-slate-400'}>{opt.count.toLocaleString()}</span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}

                      {crit.type === 'activity' && (
                        <div className="pt-1 flex items-center gap-2">
                          <input
                            type="number"
                            aria-label="Number of days"
                            min="1"
                            max="3650"
                            value={crit.value || 90}
                            onChange={(e) => updateCriterion(group.id!, crit.id!, { value: Number(e.target.value) })}
                            className="w-24 px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs"
                          />
                          <span className="text-xs text-slate-500">days</span>
                        </div>
                      )}

                      {crit.type === 'status' && (
                        <div className="pt-1">
                          <select
                            aria-label="Subscriber status"
                            value={String(crit.value || 'SUBSCRIBED')}
                            onChange={(e) =>
                              updateCriterion(group.id!, crit.id!, { value: e.target.value })
                            }
                            className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800"
                          >
                            <option value="SUBSCRIBED">Subscribed (Active)</option>
                            <option value="UNSUBSCRIBED">Unsubscribed</option>
                            <option value="BOUNCED">Bounced</option>
                          </select>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Add Filter inside Group */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => addCriterion(group.id!, 'tag')}
                      className="px-2.5 py-1 text-xs text-purple-600 bg-purple-50/80 hover:bg-purple-100 border border-purple-200/60 rounded-lg font-medium transition-colors flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      Add Tag Filter
                    </button>
                    <button
                      type="button"
                      onClick={() => addCriterion(group.id!, 'date')}
                      className="px-2.5 py-1 text-xs text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg font-medium transition-colors flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      Add Date Filter
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Live Preview Count Card (Kit style) */}
          <div className="p-4 bg-[#F7F7F2] border border-[#E5E5DF] rounded-2xl flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#111111] text-[#8BE600] flex items-center justify-center shadow-xs">
                <Users className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-[#111111] uppercase tracking-wider flex items-center gap-1.5">
                  Live Segment Audience
                  {calculating && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8BE600]" />}
                </p>
                <div className="flex items-baseline gap-2 mt-0.5">
                  <span className="text-2xl font-extrabold text-[#111111]">
                    {liveCount !== null ? liveCount : '—'}
                  </span>
                  <span className="text-xs text-[#73736C]">subscribers currently match</span>
                </div>
              </div>
            </div>

            {previewContacts.length > 0 && (
              <div className="hidden sm:flex -space-x-1.5 items-center">
                {previewContacts.slice(0, 4).map((c, i) => (
                  <div
                    key={c.id || i}
                    className="w-7 h-7 rounded-full bg-[#E5E5DF] border-2 border-white flex items-center justify-center text-[10px] font-bold text-[#111111] shadow-xs"
                    title={c.email}
                  >
                    {(c.firstName?.[0] || c.email[0]).toUpperCase()}
                  </div>
                ))}
              </div>
            )}
          </div>

        </ModalBody>

        <ModalFooter>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="px-6 py-2.5 bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] rounded-xl text-sm font-bold shadow-xs transition-all flex items-center gap-2 disabled:opacity-50"
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin text-[#0B0B0B]" aria-hidden="true" />}
            {initialSegment ? 'Update Segment' : 'Save Segment'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
