'use client';

import React, { useState, useEffect } from 'react';
import { askConfirm } from '@/lib/ui/feedback';
import { Link2, Plus, ExternalLink, Copy, Check, Trash2, Edit3, Tag as TagIcon, MousePointerClick } from 'lucide-react';
import { LinkTriggerModal } from './LinkTriggerModal';
import { formatNumber, formatDate } from '@/lib/utils';

export function LinkTriggersTab() {
  const [triggers, setTriggers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTrigger, setSelectedTrigger] = useState<any | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    fetchTriggers();
  }, []);

  const fetchTriggers = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/link-triggers');
      const json = await res.json();
      if (json.success && json.data) {
        setTriggers(json.data);
      }
    } catch (e) {
      console.error('Failed to load link triggers:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await askConfirm({
      title: 'Delete this link trigger?',
      description: 'The trigger link stops working, including in emails you’ve already sent. People who click it will see a “not found” page.',
      confirmLabel: 'Delete trigger',
    });
    if (!ok) return;
    try {
      await fetch(`/api/link-triggers/${id}`, { method: 'DELETE' });
      setTriggers((prev) => prev.filter((t) => t.id !== id));
    } catch (e) {
      console.error('Failed to delete trigger:', e);
    }
  };

  const copySmartLink = (id: string) => {
    const baseUrl = window.location.origin;
    const url = `${baseUrl}/l/${id}?c={{email}}`;
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Link Triggers (Smart Action Links)</h2>
          <p className="text-xs text-slate-500">
            Automatically tag subscribers or advance their funnel the moment they click a link in your emails.
          </p>
        </div>
        <button
          onClick={() => {
            setSelectedTrigger(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] shadow-xs transition-all active:scale-95 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Link Trigger</span>
        </button>
      </div>

      {loading ? (
        <div className="py-16 text-center text-slate-400 text-xs">Loading link triggers...</div>
      ) : triggers.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200/80 shadow-xs">
          <Link2 className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">No link triggers created yet</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
            Link triggers let you ask survey questions or self-segment subscribers with a single click.
          </p>
          <button
            onClick={() => {
              setSelectedTrigger(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-all"
          >
            <Plus className="w-4 h-4" />
            Create First Link Trigger
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-6">Trigger Name & Destination</th>
                  <th className="py-3.5 px-6">Action Performed</th>
                  <th className="py-3.5 px-6 text-center">Total Clicks</th>
                  <th className="py-3.5 px-6">Smart Tracking URL</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {triggers.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-4 px-6 font-semibold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>{t.name}</span>
                      </div>
                      <a
                        href={t.targetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-slate-400 font-normal hover:text-indigo-600 transition-colors mt-0.5 max-w-xs truncate"
                      >
                        <span className="truncate">{t.targetUrl}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </td>

                    <td className="py-4 px-6">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <TagIcon className="w-3 h-3" />
                        {t.actionType === 'ADD_TAG' ? '+ Add Tag:' : '- Remove Tag:'}{' '}
                        <strong>{t.tag?.name || 'Assigned Tag'}</strong>
                      </span>
                    </td>

                    <td className="py-4 px-6 text-center">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700">
                        <MousePointerClick className="w-3.5 h-3.5 text-[#8BE600]" />
                        {formatNumber(t.clickCount)}
                      </span>
                    </td>

                    <td className="py-4 px-6">
                      <button
                        onClick={() => copySmartLink(t.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors"
                        title="Click to copy Smart Link URL"
                      >
                        {copiedId === t.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700 font-bold">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-slate-500" />
                            <span>Copy Smart Link</span>
                          </>
                        )}
                      </button>
                    </td>

                    <td className="py-4 px-6 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setSelectedTrigger(t);
                            setModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                          title="Edit"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(t.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modalOpen && (
        <LinkTriggerModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          onSaved={fetchTriggers}
          trigger={selectedTrigger}
        />
      )}
    </div>
  );
}
