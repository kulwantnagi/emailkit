'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { TemplateBuilder, type TemplateData } from '@/components/templates/TemplateBuilder';
import { ArrowLeft, Loader2, AlertCircle } from 'lucide-react';

export default function EditTemplatePage() {
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();

  const [template, setTemplate] = useState<TemplateData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    async function loadTemplate() {
      try {
        const res = await fetch(`/api/templates/${id}`);
        const data = await res.json();
        if (res.ok && data.success && data.data) {
          setTemplate(data.data);
        } else {
          setError(data.error || 'Template not found');
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load template');
      } finally {
        setLoading(false);
      }
    }
    loadTemplate();
  }, [id]);

  if (loading) {
    return (
      <>
        <Header title="Email Template Builder" subtitle="Loading template details..." />
        <div className="flex flex-col items-center justify-center min-h-[50vh] p-8">
          <Loader2 className="w-8 h-8 animate-spin text-[#518a00] mb-3" />
          <p className="text-sm font-semibold text-slate-600">Loading template in builder...</p>
        </div>
      </>
    );
  }

  if (error || !template) {
    return (
      <>
        <Header title="Template Not Found" subtitle="The requested template could not be loaded." />
        <div className="max-w-xl mx-auto my-12 p-6 bg-white rounded-2xl border border-slate-200 shadow-xs text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-base text-slate-900">Template Missing or Deleted</h3>
            <p className="text-xs text-slate-500 mt-1">{error || 'This template does not exist or has been removed.'}</p>
          </div>
          <Link
            href="/templates"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Templates</span>
          </Link>
        </div>
      </>
    );
  }

  return <TemplateBuilder initialData={template} mode="edit" />;
}
