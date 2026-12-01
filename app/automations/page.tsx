'use client';

import React, { useState, useEffect } from 'react';
import { askConfirm, toast } from '@/lib/ui/feedback';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/Header';
import { formatDate } from '@/lib/utils';
import {
  Zap,
  Plus,
  Play,
  Pause,
  ArrowRight,
  Clock,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Workflow as WorkflowIcon,
  Link2,
  GitCommit,
} from 'lucide-react';
import { LinkTriggersTab } from '@/components/automations/LinkTriggersTab';
import { RulesTab } from '@/components/automations/RulesTab';

interface Workflow {
  id: string;
  name: string;
  description?: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED';
  triggerType: string;
  createdAt: string;
  steps: any[];
  _count?: { runs: number };
}

export default function AutomationsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'workflows' | 'rules' | 'linkTriggers'>('workflows');
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    fetchWorkflows();
  }, []);

  const fetchWorkflows = async () => {
    try {
      const res = await fetch('/api/automations');
      const data = await res.json();
      if (data.success) {
        setWorkflows(data.data);
      }
    } catch (err) {
      console.error('Failed to load workflows:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNew = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const res = await fetch('/api/automations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Welcome & Onboarding Sequence',
          triggerType: 'SUBSCRIBER_CREATED',
          description: 'Automatically send welcome email and tag new subscribers',
        }),
      });
      const data = await res.json();
      if (data.success && data.data?.id) {
        router.push(`/automations/${data.data.id}`);
      } else {
        toast.error(data.error || 'Failed to create workflow');
        setCreating(false);
      }
    } catch (err: any) {
      toast.error(err.message || 'Error creating workflow');
      setCreating(false);
    }
  };

  const handleToggleStatus = async (wf: Workflow) => {
    const nextStatus = wf.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    setWorkflows((prev) => prev.map((w) => (w.id === wf.id ? { ...w, status: nextStatus } : w)));

    try {
      await fetch(`/api/automations/${wf.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...wf,
          status: nextStatus,
        }),
      });
    } catch (err) {
      console.error('Failed to toggle workflow status:', err);
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await askConfirm({
      title: 'Delete this automation?',
      description: 'It stops running. This can’t be undone.',
      confirmLabel: 'Delete automation',
    });
    if (!ok) return;

    setWorkflows((prev) => prev.filter((w) => w.id !== id));
    try {
      await fetch(`/api/automations/${id}`, { method: 'DELETE' });
    } catch (err) {
      console.error('Failed to delete workflow:', err);
    }
  };

  const activeCount = workflows.filter((w) => w.status === 'ACTIVE').length;
  const totalRuns = workflows.reduce((acc, w) => acc + (w._count?.runs || 0), 0);

  return (
    <>
      <Header title="Automations" subtitle="Event-driven workflows, auto-responders, and drip sequences" />

      <div className="p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8 max-w-7xl mx-auto w-full">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200/80 pb-4 overflow-x-auto">
          <button
            onClick={() => setActiveTab('workflows')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'workflows'
                ? 'bg-[#0B0B0B] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
            }`}
          >
            <WorkflowIcon className="w-4 h-4 text-[#8BE600]" />
            <span>Visual Workflows</span>
          </button>

          <button
            onClick={() => setActiveTab('rules')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'rules'
                ? 'bg-[#0B0B0B] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
            }`}
          >
            <GitCommit className="w-4 h-4 text-[#8BE600]" />
            <span>Event Rules (If This, Then That)</span>
          </button>

          <button
            onClick={() => setActiveTab('linkTriggers')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              activeTab === 'linkTriggers'
                ? 'bg-[#0B0B0B] text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
            }`}
          >
            <Link2 className="w-4 h-4 text-[#8BE600]" />
            <span>Link Triggers (Smart Links)</span>
          </button>
        </div>

        {activeTab === 'rules' ? (
          <RulesTab />
        ) : activeTab === 'linkTriggers' ? (
          <LinkTriggersTab />
        ) : (
          <>
            {/* Top Action Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">Workflows & Drip Engine</h2>
                <p className="text-xs text-slate-500">Automate emails, tag assignments, webhook dispatches, and delays.</p>
              </div>
              <button
                onClick={handleCreateNew}
                disabled={creating}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] shadow-xs transition-all active:scale-95 disabled:opacity-50 self-start sm:self-auto"
              >
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                <span>Create Workflow</span>
              </button>
            </div>

        {/* 3 Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Workflows</span>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">{workflows.length}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
              <WorkflowIcon className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Active & Running</span>
              <p className="text-2xl font-extrabold text-emerald-600 mt-1">{activeCount}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Zap className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Executions</span>
              <p className="text-2xl font-extrabold text-indigo-600 mt-1">{totalRuns}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Workflows List */}
        {loading ? (
          <div className="p-16 flex items-center justify-center text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mb-2" />
          </div>
        ) : workflows.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-16 text-center shadow-sm">
            <Zap className="w-12 h-12 text-amber-500/80 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800">No automation workflows created</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Automate your email sequences, welcome series, and subscriber tagging with our visual linear builder.
            </p>
            <button
              onClick={handleCreateNew}
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-600/20 transition-all"
            >
              <Plus className="w-4 h-4" />
              Build First Workflow
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {workflows.map((wf) => {
              const isActive = wf.status === 'ACTIVE';
              return (
                <div
                  key={wf.id}
                  onClick={() => router.push(`/automations/${wf.id}`)}
                  className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm hover:shadow-md hover:border-indigo-200 cursor-pointer transition-all flex flex-col justify-between group"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 uppercase tracking-wide">
                        {wf.triggerType}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleStatus(wf);
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {isActive ? <Play className="w-3 h-3 fill-emerald-600" /> : <Pause className="w-3 h-3" />}
                        <span>{isActive ? 'Active' : 'Paused'}</span>
                      </button>
                    </div>

                    <div>
                      <h3 className="font-bold text-base text-slate-900 group-hover:text-indigo-600 transition-colors">
                        {wf.name}
                      </h3>
                      {wf.description && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">{wf.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="pt-6 mt-6 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                    <span>{wf.steps?.length || 0} Steps • {wf._count?.runs || 0} runs</span>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={(e) => handleDelete(wf.id, e)}
                        className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                        title="Delete Workflow"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-indigo-600 font-semibold group-hover:translate-x-1 transition-transform">
                        Edit →
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
          </>
        )}
      </div>
    </>
  );
}
