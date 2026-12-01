'use client';

import React, { useState, useEffect } from 'react';
import { askConfirm } from '@/lib/ui/feedback';
import { Header } from '@/components/Header';
import { FormModal } from '@/components/forms/FormModal';
import { EmbedCodeModal } from '@/components/forms/EmbedCodeModal';
import { formatNumber, formatDate } from '@/lib/utils';
import {
  FormInput,
  Plus,
  Code2,
  Eye,
  CheckCircle2,
  Percent,
  Trash2,
  Edit3,
  Tag as TagIcon,
  Layers,
  Sparkles,
} from 'lucide-react';

export default function FormsPage() {
  const [forms, setForms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [embedModalOpen, setEmbedModalOpen] = useState(false);
  const [selectedForm, setSelectedForm] = useState<any | null>(null);

  useEffect(() => {
    fetchForms();
  }, []);

  const fetchForms = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/forms');
      const data = await res.json();
      if (data.success && data.data) {
        setForms(data.data);
      }
    } catch (err) {
      console.error('Failed to load forms:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await askConfirm({
      title: 'Delete this form?',
      description: 'Any page where it is embedded will stop collecting sign-ups.',
      confirmLabel: 'Delete form',
    });
    if (!ok) return;
    try {
      await fetch(`/api/forms/${id}`, { method: 'DELETE' });
      setForms((prev) => prev.filter((f) => f.id !== id));
    } catch (err) {
      console.error('Failed to delete form:', err);
    }
  };

  const totalForms = forms.length;
  const totalViews = forms.reduce((acc, f) => acc + (f.viewsCount || 0), 0);
  const totalSubmissions = forms.reduce((acc, f) => acc + (f.submissionsCount || 0), 0);
  const avgConversion = totalViews > 0 ? ((totalSubmissions / totalViews) * 100).toFixed(1) : '0.0';

  return (
    <>
      <Header title="Forms & Pages" subtitle="Create high-converting embeddable signup forms to grow your subscriber list" />

      <div className="p-4 sm:p-6 lg:p-6 space-y-6 max-w-7xl mx-auto w-full">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Embeddable Lead Capture Forms</h2>
            <p className="text-xs text-slate-500">
              Build Inline, Modal, or Slide-in forms that automatically tag new subscribers and embed anywhere.
            </p>
          </div>
          <button
            onClick={() => {
              setSelectedForm(null);
              setFormModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] shadow-xs transition-all active:scale-95 self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">Create New Form</span>
          </button>
        </div>

        {/* 4 Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/80 shadow-xs">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Forms</span>
            <p className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 sm:mt-2">{formatNumber(totalForms)}</p>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/80 shadow-xs">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">Form Views</span>
            <p className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 sm:mt-2">{formatNumber(totalViews)}</p>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/80 shadow-xs">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">Submissions</span>
            <p className="text-xl sm:text-2xl font-extrabold text-emerald-600 mt-1 sm:mt-2">{formatNumber(totalSubmissions)}</p>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200/80 shadow-xs">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider">Avg Conversion</span>
            <p className="text-xl sm:text-2xl font-extrabold text-purple-600 mt-1 sm:mt-2">{avgConversion}%</p>
          </div>
        </div>

        {/* Forms Content Container */}
        {loading ? (
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 p-12 text-center text-slate-400 text-xs">
            Loading forms...
          </div>
        ) : forms.length === 0 ? (
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 p-12 sm:p-16 text-center shadow-xs">
            <FormInput className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800">No forms created yet</h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Capture new email subscribers by embedding a clean, high-converting form on your website.
            </p>
            <button
              onClick={() => {
                setSelectedForm(null);
                setFormModalOpen(true);
              }}
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Your First Form
            </button>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table (>= md) */}
            <div className="hidden md:block bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/60 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="py-3.5 pl-6 pr-3 whitespace-nowrap">Form Name</th>
                      <th className="py-3.5 px-3 whitespace-nowrap">Type</th>
                      <th className="py-3.5 px-3 whitespace-nowrap">Auto-Assign Tag</th>
                      <th className="py-3.5 px-3 text-center whitespace-nowrap">Views</th>
                      <th className="py-3.5 px-3 text-center whitespace-nowrap">Submissions</th>
                      <th className="py-3.5 px-3 text-center whitespace-nowrap">Conversion</th>
                      <th className="py-3.5 px-3 whitespace-nowrap">Embed Code</th>
                      <th className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {forms.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 pl-6 pr-3 font-semibold text-slate-900 whitespace-nowrap">
                          <span>{f.name}</span>
                          <p className="text-xs text-slate-400 font-normal truncate max-w-[200px]">{f.title}</p>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 whitespace-nowrap">
                            {f.type}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {f.tag ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                              <TagIcon className="w-3 h-3 shrink-0" />
                              <span className="whitespace-nowrap">{f.tag.name}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 whitespace-nowrap">None</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-center font-medium text-slate-700 whitespace-nowrap">
                          {formatNumber(f.viewsCount)}
                        </td>

                        <td className="py-3.5 px-3 text-center font-bold text-emerald-600 whitespace-nowrap">
                          {formatNumber(f.submissionsCount)}
                        </td>

                        <td className="py-3.5 px-3 text-center font-bold text-purple-600 whitespace-nowrap">
                          {f.conversionRate}%
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <button
                            onClick={() => {
                              setSelectedForm(f);
                              setEmbedModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#0B0B0B] text-white hover:bg-slate-800 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Code2 className="w-3.5 h-3.5 text-[#8BE600] shrink-0" />
                            <span className="whitespace-nowrap">Get Embed Code</span>
                          </button>
                        </td>

                        <td className="py-3.5 pl-3 pr-6 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedForm(f);
                                setFormModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Edit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDelete(f.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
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

            {/* Mobile Cards View (< md) */}
            <div className="md:hidden space-y-3">
              {forms.map((f) => (
                <div
                  key={f.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-sm text-slate-900 truncate">{f.name}</h3>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 uppercase">
                          {f.type}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 truncate mt-0.5">{f.title}</p>
                    </div>

                    {f.tag && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        <TagIcon className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate max-w-[80px]">{f.tag.name}</span>
                      </span>
                    )}
                  </div>

                  {/* 3 Metrics in 1 row */}
                  <div className="grid grid-cols-3 gap-2 bg-[#F7F7F2] rounded-xl p-2.5 text-center border border-[#E5E5DF]/60">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Views</span>
                      <span className="text-xs font-bold text-slate-800 mt-0.5 block">{formatNumber(f.viewsCount)}</span>
                    </div>
                    <div className="border-x border-slate-200">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Submits</span>
                      <span className="text-xs font-bold text-emerald-600 mt-0.5 block">{formatNumber(f.submissionsCount)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Conv %</span>
                      <span className="text-xs font-bold text-purple-600 mt-0.5 block">{f.conversionRate}%</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      onClick={() => {
                        setSelectedForm(f);
                        setEmbedModalOpen(true);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold bg-[#0B0B0B] text-white hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5 text-[#8BE600] shrink-0" />
                      <span>Get Embed Code</span>
                    </button>
                    <button
                      onClick={() => {
                        setSelectedForm(f);
                        setFormModalOpen(true);
                      }}
                      className="p-2 rounded-xl text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
                      title="Edit Form"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(f.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 bg-slate-100 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Delete Form"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {formModalOpen && (
        <FormModal
          isOpen={formModalOpen}
          onClose={() => setFormModalOpen(false)}
          onSaved={fetchForms}
          form={selectedForm}
        />
      )}

      {embedModalOpen && selectedForm && (
        <EmbedCodeModal
          isOpen={embedModalOpen}
          onClose={() => setEmbedModalOpen(false)}
          form={selectedForm}
        />
      )}
    </>
  );
}
