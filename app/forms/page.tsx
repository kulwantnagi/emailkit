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
  const [canRelease, setCanRelease] = useState(false);
  const [releasing, setReleasing] = useState<string | null>(null);
  const [releaseError, setReleaseError] = useState<string | null>(null);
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
        setCanRelease(Boolean(data.canRelease));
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

  const handleRelease = async (id: string) => {
    const ok = await askConfirm({
      title: 'Release this form?',
      description: 'Confirmation emails that were held will be sent over the next few minutes.',
      confirmLabel: 'Release',
    });
    if (!ok) return;
    setReleasing(id);
    setReleaseError(null);
    try {
      const res = await fetch(`/api/forms/${id}/release`, { method: 'POST' });
      const data = await res.json();
      if (!data.success) throw new Error(data.error);
      await fetchForms();
    } catch (err) {
      console.error('Failed to release form:', err);
      setReleaseError('The form could not be released. Try again.');
    } finally {
      setReleasing(null);
    }
  };

  const totalForms = forms.length;
  const totalViews = forms.reduce((acc, f) => acc + (f.viewsCount || 0), 0);
  const totalSubmissions = forms.reduce((acc, f) => acc + (f.submissionsCount || 0), 0);
  const avgConversion = totalViews > 0 ? ((totalSubmissions / totalViews) * 100).toFixed(1) : '0.0';

  return (
    <>
      <Header title="Forms & Pages" subtitle="Create high-converting embeddable signup forms to grow your subscriber list" />

      <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
        {forms
          .filter((f) => f.emailsHeldAt)
          .map((f) => (
            <div
              key={f.id}
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl text-sm bg-rose-50 text-rose-800 border border-rose-200"
            >
              <div className="min-w-0">
                <p className="font-medium">Confirmation emails for &ldquo;{f.name}&rdquo; are on hold</p>
                <p className="text-xs mt-0.5">
                  {f.emailsHeldReason} New signups are saved.{' '}
                  {canRelease ? 'Check the form for bot signups, then release it.' : 'Ask an admin to release it.'}
                </p>
              </div>
              {canRelease && (
                <button
                  onClick={() => handleRelease(f.id)}
                  disabled={releasing === f.id}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-[#1A1A1A] hover:bg-black text-white disabled:opacity-50 self-start sm:self-auto shrink-0 cursor-pointer"
                >
                  {releasing === f.id ? 'Releasing...' : 'Release'}
                </button>
              )}
            </div>
          ))}
        {releaseError && <p className="text-xs text-rose-600">{releaseError}</p>}

        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-medium text-stone-900 tracking-tight">Embeddable Lead Capture Forms</h2>
            <p className="text-xs text-stone-500">
              Build Inline, Modal, or Slide-in forms that automatically tag new subscribers and embed anywhere.
            </p>
          </div>
          <button
            onClick={() => {
              setSelectedForm(null);
              setFormModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-medium text-xs bg-[#1A1A1A] hover:bg-black text-white  transition-all  self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">Create New Form</span>
          </button>
        </div>

        {/* 4 Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-stone-200/80 ">
            <span className="text-[10px] sm:text-[11px] font-medium text-stone-400 ">Total Forms</span>
            <p className="text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#1A1A1A] mt-1 sm:mt-2">{formatNumber(totalForms)}</p>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-stone-200/80 ">
            <span className="text-[10px] sm:text-[11px] font-medium text-stone-400 ">Form Views</span>
            <p className="text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#1A1A1A] mt-1 sm:mt-2">{formatNumber(totalViews)}</p>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-stone-200/80 ">
            <span className="text-[10px] sm:text-[11px] font-medium text-stone-400 ">Submissions</span>
            <p className="text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#1A1A1A] mt-1 sm:mt-2">{formatNumber(totalSubmissions)}</p>
          </div>

          <div className="bg-white rounded-2xl p-3.5 sm:p-5 border border-stone-200/80 ">
            <span className="text-[10px] sm:text-[11px] font-medium text-stone-400 ">Avg Conversion</span>
            <p className="text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#1A1A1A] mt-1 sm:mt-2">{avgConversion}%</p>
          </div>
        </div>

        {/* Forms Content Container */}
        {loading ? (
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-stone-200/80 p-12 text-center text-stone-400 text-xs">
            Loading forms...
          </div>
        ) : forms.length === 0 ? (
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-stone-200/80 p-12 sm:p-16 text-center ">
            <FormInput className="w-12 h-12 text-stone-300 mx-auto mb-3" />
            <h3 className="text-base font-medium text-stone-800">No forms created yet</h3>
            <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
              Capture new email subscribers by embedding a clean, high-converting form on your website.
            </p>
            <button
              onClick={() => {
                setSelectedForm(null);
                setFormModalOpen(true);
              }}
              className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-xl text-xs font-medium bg-[#1A1A1A] text-white hover:bg-black transition-all  cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Your First Form
            </button>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table (>= md) */}
            <div className="hidden md:block bg-white rounded-2xl border border-stone-200/80  overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-stone-200/80 bg-stone-50/60 text-[11px] font-medium text-stone-500 ">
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
                  <tbody className="divide-y divide-stone-100">
                    {forms.map((f) => (
                      <tr key={f.id} className="hover:bg-stone-50/60 transition-colors">
                        <td className="py-3.5 pl-6 pr-3 font-semibold text-stone-900 whitespace-nowrap">
                          <span>{f.name}</span>
                          <p className="text-xs text-stone-400 font-normal truncate max-w-[200px]">{f.title}</p>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-stone-100 text-stone-700 whitespace-nowrap">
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
                            <span className="text-xs text-stone-400 whitespace-nowrap">None</span>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-center font-medium text-stone-700 whitespace-nowrap">
                          {formatNumber(f.viewsCount)}
                        </td>

                        <td className="py-3.5 px-3 text-center font-medium text-emerald-600 whitespace-nowrap">
                          {formatNumber(f.submissionsCount)}
                        </td>

                        <td className="py-3.5 px-3 text-center font-medium text-purple-600 whitespace-nowrap">
                          {f.conversionRate}%
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <button
                            onClick={() => {
                              setSelectedForm(f);
                              setEmbedModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#1A1A1A] text-white hover:bg-stone-800 transition-colors  whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Code2 className="w-3.5 h-3.5 shrink-0" />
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
                              className="p-1.5 rounded-lg text-stone-400 hover:text-stone-600 hover:bg-stone-100 transition-colors cursor-pointer"
                              title="Edit"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDelete(f.id)}
                              className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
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
                  className="bg-white rounded-2xl border border-stone-200/80 p-4  space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-medium text-sm text-stone-900 truncate">{f.name}</h3>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-stone-100 text-stone-700 ">
                          {f.type}
                        </span>
                      </div>
                      <p className="text-xs text-stone-400 truncate mt-0.5">{f.title}</p>
                    </div>

                    {f.tag && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        <TagIcon className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate max-w-[80px]">{f.tag.name}</span>
                      </span>
                    )}
                  </div>

                  {/* 3 Metrics in 1 row */}
                  <div className="grid grid-cols-3 gap-2 bg-[#F7F5F2] rounded-xl p-2.5 text-center border border-[#E9E4DD]/60">
                    <div>
                      <span className="text-[10px] font-medium text-stone-400  block">Views</span>
                      <span className="text-xs font-medium text-stone-800 mt-0.5 block">{formatNumber(f.viewsCount)}</span>
                    </div>
                    <div className="border-x border-stone-200">
                      <span className="text-[10px] font-medium text-stone-400  block">Submits</span>
                      <span className="text-xs font-medium text-emerald-600 mt-0.5 block">{formatNumber(f.submissionsCount)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-medium text-stone-400  block">Conv %</span>
                      <span className="text-xs font-medium text-purple-600 mt-0.5 block">{f.conversionRate}%</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      onClick={() => {
                        setSelectedForm(f);
                        setEmbedModalOpen(true);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-medium bg-[#1A1A1A] text-white hover:bg-stone-800 transition-colors  cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Get Embed Code</span>
                    </button>
                    <button
                      onClick={() => {
                        setSelectedForm(f);
                        setFormModalOpen(true);
                      }}
                      className="p-2 rounded-xl text-stone-500 hover:text-stone-800 bg-stone-100 hover:bg-stone-200 transition-colors cursor-pointer"
                      title="Edit Form"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(f.id)}
                      className="p-2 rounded-xl text-stone-400 hover:text-rose-600 bg-stone-100 hover:bg-rose-50 transition-colors cursor-pointer"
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
