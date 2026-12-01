'use client';

import React, { useState, useEffect } from 'react';
import { askConfirm, toast } from '@/lib/ui/feedback';
import {
  GitCommit,
  Plus,
  Play,
  Pause,
  Trash2,
  ArrowRight,
  FormInput,
  Tag as TagIcon,
  Link2,
  Send,
  UserCheck,
  UserX,
  Clock,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Zap,
} from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';

interface AutomationRuleItem {
  id: string;
  name: string;
  triggerType: string;
  triggerConfig: any;
  actionType: string;
  actionConfig: any;
  isActive: boolean;
  runsCount: number;
  createdAt: string;
}

export function RulesTab() {
  const [rules, setRules] = useState<AutomationRuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Reference options for dropdowns
  const [forms, setForms] = useState<Array<{ id: string; name: string }>>([]);
  const [tags, setTags] = useState<Array<{ id: string; name: string; color?: string }>>([]);
  const [linkTriggers, setLinkTriggers] = useState<Array<{ id: string; name: string }>>([]);
  const [sequences, setSequences] = useState<Array<{ id: string; name: string }>>([]);

  // Create Modal state
  const [ruleName, setRuleName] = useState('');
  const [triggerType, setTriggerType] = useState('FORM_SUBMITTED');
  const [triggerTargetId, setTriggerTargetId] = useState('ANY');
  const [actionType, setActionType] = useState('ADD_TAG');
  const [actionTargetId, setActionTargetId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchRules();
    fetchOptions();
  }, []);

  const fetchRules = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/automations/rules');
      const data = await res.json();
      if (data.success) {
        setRules(data.data);
      }
    } catch (err) {
      console.error('Error fetching rules:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchOptions = async () => {
    try {
      const [formsRes, tagsRes, linksRes, seqRes] = await Promise.all([
        fetch('/api/forms').then((r) => r.json()).catch(() => ({ data: [] })),
        fetch('/api/tags').then((r) => r.json()).catch(() => ({ data: [] })),
        fetch('/api/link-triggers').then((r) => r.json()).catch(() => ({ data: [] })),
        fetch('/api/sequences').then((r) => r.json()).catch(() => ({ data: [] })),
      ]);

      if (formsRes.data) setForms(formsRes.data);
      if (tagsRes.data) setTags(tagsRes.data);
      if (linksRes.data) setLinkTriggers(linksRes.data);
      if (seqRes.data) setSequences(seqRes.data);
    } catch (err) {
      console.error('Error loading rule reference options:', err);
    }
  };

  const handleToggleRule = async (rule: AutomationRuleItem) => {
    const nextActive = !rule.isActive;
    setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isActive: nextActive } : r)));

    try {
      await fetch(`/api/automations/rules/${rule.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextActive }),
      });
    } catch {
      fetchRules();
    }
  };

  const handleDeleteRule = async (id: string) => {
    const ok = await askConfirm({
      title: 'Delete this rule?',
      description: 'It stops running straight away.',
      confirmLabel: 'Delete rule',
    });
    if (!ok) return;
    setRules((prev) => prev.filter((r) => r.id !== id));

    try {
      await fetch(`/api/automations/rules/${id}`, { method: 'DELETE' });
    } catch {
      fetchRules();
    }
  };

  const handleCreateRuleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleName.trim()) {
      toast.warning('Please provide a name for this rule.');
      return;
    }

    // Build triggerConfig
    const triggerConfig: Record<string, any> = {};
    if (triggerType === 'FORM_SUBMITTED') triggerConfig.formId = triggerTargetId;
    else if (triggerType === 'TAG_ADDED') triggerConfig.tagId = triggerTargetId;
    else if (triggerType === 'LINK_CLICKED') triggerConfig.linkTriggerId = triggerTargetId;
    else if (triggerType === 'SEQUENCE_COMPLETED') triggerConfig.sequenceId = triggerTargetId;

    // Build actionConfig
    const actionConfig: Record<string, any> = {};
    if (actionType === 'ADD_TAG' || actionType === 'REMOVE_TAG') {
      if (!actionTargetId) {
        toast.warning('Please select a target tag for this action.');
        return;
      }
      actionConfig.tagId = actionTargetId;
    } else if (actionType === 'SUBSCRIBE_SEQUENCE') {
      if (!actionTargetId) {
        toast.warning('Please select a target sequence.');
        return;
      }
      actionConfig.sequenceId = actionTargetId;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/automations/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: ruleName.trim(),
          triggerType,
          triggerConfig,
          actionType,
          actionConfig,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setShowCreateModal(false);
        setRuleName('');
        setTriggerTargetId('ANY');
        setActionTargetId('');
        fetchRules();
      } else {
        toast.error(data.error || 'Failed to save automation rule');
      }
    } catch {
      toast.error('Error creating rule');
    } finally {
      setSaving(false);
    }
  };

  const getTriggerLabel = (type: string, config: any) => {
    if (type === 'FORM_SUBMITTED') {
      if (!config?.formId || config.formId === 'ANY') return 'Any form is submitted';
      const form = forms.find((f) => f.id === config.formId);
      return `Form submitted: "${form?.name || 'Selected Form'}"`;
    }
    if (type === 'TAG_ADDED') {
      if (!config?.tagId || config.tagId === 'ANY') return 'Any tag is added';
      const tag = tags.find((t) => t.id === config.tagId);
      return `Tag added: "${tag?.name || 'Selected Tag'}"`;
    }
    if (type === 'LINK_CLICKED') {
      if (!config?.linkTriggerId || config.linkTriggerId === 'ANY') return 'Any smart link clicked';
      const link = linkTriggers.find((l) => l.id === config.linkTriggerId);
      return `Link clicked: "${link?.name || 'Smart Link'}"`;
    }
    if (type === 'CONTACT_SUBSCRIBED') {
      return 'New contact subscribes';
    }
    if (type === 'SEQUENCE_COMPLETED') {
      if (!config?.sequenceId || config.sequenceId === 'ANY') return 'Any sequence completed';
      const seq = sequences.find((s) => s.id === config.sequenceId);
      return `Sequence completed: "${seq?.name || 'Sequence'}"`;
    }
    return type;
  };

  const getActionLabel = (type: string, config: any) => {
    if (type === 'ADD_TAG') {
      const tag = tags.find((t) => t.id === config?.tagId);
      return `Add Tag: "${tag?.name || 'Tag'}"`;
    }
    if (type === 'REMOVE_TAG') {
      const tag = tags.find((t) => t.id === config?.tagId);
      return `Remove Tag: "${tag?.name || 'Tag'}"`;
    }
    if (type === 'SUBSCRIBE_SEQUENCE') {
      const seq = sequences.find((s) => s.id === config?.sequenceId);
      return `Subscribe to Sequence: "${seq?.name || 'Sequence'}"`;
    }
    if (type === 'UNSUBSCRIBE') {
      return 'Unsubscribe contact';
    }
    return type;
  };

  return (
    <div className="space-y-6">
      {/* Tab Header Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Event Rules (If This, Then That)</h2>
          <p className="text-xs text-slate-500">
            Set up lightweight 1-step automations in seconds without drawing node diagrams.
          </p>
        </div>

        <button
          onClick={() => {
            setShowCreateModal(true);
            if (tags.length > 0 && !actionTargetId) setActionTargetId(tags[0].id);
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] shadow-xs transition-all active:scale-95 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>+ Add Rule</span>
        </button>
      </div>

      {/* Rules Grid */}
      {loading ? (
        <div className="p-16 flex items-center justify-center text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-[#8BE600]" />
        </div>
      ) : rules.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-16 text-center shadow-xs">
          <GitCommit className="w-12 h-12 text-[#8BE600] mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">No automation rules created yet</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Automatically add tags when someone clicks a link, enroll subscribers into sequences when they submit a form, and more.
          </p>
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#0B0B0B] text-white hover:bg-slate-800 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4 text-[#8BE600]" />
            Create First Rule
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {rules.map((rule) => {
            const isActive = rule.isActive;
            return (
              <div
                key={rule.id}
                className={`bg-white rounded-2xl border transition-all p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                  isActive ? 'border-slate-200/80 hover:border-slate-300' : 'border-slate-200 opacity-60'
                }`}
              >
                <div className="space-y-3 flex-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                      {isActive ? 'Active' : 'Paused'}
                    </span>

                    <h3 className="font-extrabold text-sm text-slate-900">{rule.name}</h3>

                    <span className="text-[11px] font-semibold text-slate-400">
                      • {rule.runsCount} {rule.runsCount === 1 ? 'execution' : 'executions'}
                    </span>
                  </div>

                  {/* Visual If This -> Then That Flow */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-900 text-xs font-semibold">
                      <Zap className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="font-bold text-[10px] uppercase tracking-wider text-amber-700">When:</span>
                      <span className="truncate">{getTriggerLabel(rule.triggerType, rule.triggerConfig)}</span>
                    </div>

                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />

                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#8BE600]/15 border border-[#8BE600]/30 text-[#1f4200] text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#589b00] shrink-0" />
                      <span className="font-bold text-[10px] uppercase tracking-wider text-[#356300]">Then:</span>
                      <span className="truncate">{getActionLabel(rule.actionType, rule.actionConfig)}</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                  <button
                    onClick={() => handleToggleRule(rule)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-emerald-600" />}
                    <span>{isActive ? 'Pause' : 'Activate'}</span>
                  </button>

                  <button
                    onClick={() => handleDeleteRule(rule.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                    title="Delete rule"
                    aria-label="Delete rule"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Rule Modal */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        dismissible={!saving}
        title="Create automation rule"
        description="If a trigger occurs, instantly execute an action"
        icon={<GitCommit />}
        size="lg"
      >
        <form onSubmit={handleCreateRuleSubmit} className="modal-form">
          <ModalBody className="space-y-4">
            <div>
              <label htmlFor="rule-name" className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Rule name
              </label>
              <input
                id="rule-name"
                type="text"
                required
                placeholder="e.g., Tag buyers when link is clicked"
                value={ruleName}
                onChange={(e) => setRuleName(e.target.value)}
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#8BE600]"
              />
            </div>

            {/* Trigger Section */}
            <div className="p-4 bg-amber-50/50 rounded-2xl border border-amber-200/80 space-y-3">
              <label htmlFor="rule-trigger-type" className="block text-xs font-bold uppercase tracking-wider text-amber-900">
                1. Trigger (When this happens...)
              </label>
              <select
                id="rule-trigger-type"
                value={triggerType}
                onChange={(e) => {
                  setTriggerType(e.target.value);
                  setTriggerTargetId('ANY');
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-amber-300 bg-white text-slate-800"
              >
                <option value="FORM_SUBMITTED">Form is submitted</option>
                <option value="TAG_ADDED">Tag is added to contact</option>
                <option value="LINK_CLICKED">Link trigger is clicked</option>
                <option value="CONTACT_SUBSCRIBED">Contact subscribes</option>
                <option value="SEQUENCE_COMPLETED">Sequence is completed</option>
              </select>

              {/* Sub-selectors for trigger */}
              {triggerType === 'FORM_SUBMITTED' && (
                <div>
                  <label htmlFor="rule-trigger-form" className="text-[10px] font-bold text-slate-500 uppercase">Which form?</label>
                  <select
                    id="rule-trigger-form"
                    value={triggerTargetId}
                    onChange={(e) => setTriggerTargetId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white mt-1"
                  >
                    <option value="ANY">Any form</option>
                    {forms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {triggerType === 'TAG_ADDED' && (
                <div>
                  <label htmlFor="rule-trigger-tag" className="text-[10px] font-bold text-slate-500 uppercase">Which tag?</label>
                  <select
                    id="rule-trigger-tag"
                    value={triggerTargetId}
                    onChange={(e) => setTriggerTargetId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white mt-1"
                  >
                    <option value="ANY">Any tag</option>
                    {tags.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {triggerType === 'LINK_CLICKED' && (
                <div>
                  <label htmlFor="rule-trigger-link" className="text-[10px] font-bold text-slate-500 uppercase">Which link trigger?</label>
                  <select
                    id="rule-trigger-link"
                    value={triggerTargetId}
                    onChange={(e) => setTriggerTargetId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white mt-1"
                  >
                    <option value="ANY">Any smart link</option>
                    {linkTriggers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {triggerType === 'SEQUENCE_COMPLETED' && (
                <div>
                  <label htmlFor="rule-trigger-sequence" className="text-[10px] font-bold text-slate-500 uppercase">Which sequence?</label>
                  <select
                    id="rule-trigger-sequence"
                    value={triggerTargetId}
                    onChange={(e) => setTriggerTargetId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white mt-1"
                  >
                    <option value="ANY">Any sequence</option>
                    {sequences.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Action Section */}
            <div className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-200/80 space-y-3">
              <label htmlFor="rule-action-type" className="block text-xs font-bold uppercase tracking-wider text-emerald-900">
                2. Action (Then do this...)
              </label>
              <select
                id="rule-action-type"
                value={actionType}
                onChange={(e) => {
                  const newType = e.target.value;
                  setActionType(newType);
                  if ((newType === 'ADD_TAG' || newType === 'REMOVE_TAG') && tags.length > 0) {
                    setActionTargetId(tags[0].id);
                  } else if (newType === 'SUBSCRIBE_SEQUENCE' && sequences.length > 0) {
                    setActionTargetId(sequences[0].id);
                  } else {
                    setActionTargetId('');
                  }
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-emerald-300 bg-white text-slate-800"
              >
                <option value="ADD_TAG">Add Tag</option>
                <option value="REMOVE_TAG">Remove Tag</option>
                <option value="SUBSCRIBE_SEQUENCE">Subscribe to Sequence</option>
                <option value="UNSUBSCRIBE">Unsubscribe Contact</option>
              </select>

              {(actionType === 'ADD_TAG' || actionType === 'REMOVE_TAG') && (
                <div>
                  <label htmlFor="rule-action-tag" className="text-[10px] font-bold text-slate-500 uppercase">Target tag</label>
                  <select
                    id="rule-action-tag"
                    required
                    value={actionTargetId}
                    onChange={(e) => setActionTargetId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white mt-1"
                  >
                    <option value="">Select a tag...</option>
                    {tags.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {actionType === 'SUBSCRIBE_SEQUENCE' && (
                <div>
                  <label htmlFor="rule-action-sequence" className="text-[10px] font-bold text-slate-500 uppercase">Target sequence</label>
                  <select
                    id="rule-action-sequence"
                    required
                    value={actionTargetId}
                    onChange={(e) => setActionTargetId(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white mt-1"
                  >
                    <option value="">Select a sequence...</option>
                    {sequences.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </ModalBody>

          <ModalFooter>
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-bold rounded-xl bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>Save Rule</span>
            </button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}
