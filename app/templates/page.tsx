'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Header } from '@/components/Header';
import { Modal, ModalBody } from '@/components/ui/Modal';
import { askConfirm, toast } from '@/lib/ui/feedback';
import { sanitizeEmailHtml } from '@/lib/email/sanitize';
import {
  FileCode,
  Plus,
  Eye,
  Send,
  Trash2,
  Edit3,
  Search,
  Sparkles,
  Smartphone,
  Monitor,
  CheckCircle2,
  Clock,
  Layers,
} from 'lucide-react';

interface Template {
  id: string;
  name: string;
  subject: string;
  htmlContent: string;
  category: string;
  createdAt: string;
  isDefault?: boolean;
}

const DEFAULT_TEMPLATES: Template[] = [
  {
    id: 'default-double-opt-in',
    name: 'Subscription Confirmation (Double Opt-In)',
    subject: 'Please confirm your subscription to {{senderName}}',
    category: 'double-opt-in',
    isDefault: true,
    htmlContent: `<div style="max-width: 600px; margin: 0 auto; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #ffffff; padding: 36px 28px; border-radius: 16px; border: 1px solid #e2e8f0; color: #334155;">
  <div style="text-align: center; margin-bottom: 24px;">
    <h1 style="color: #0f172a; font-size: 24px; font-weight: 800; margin: 0 0 10px;">Confirm your subscription</h1>
    <p style="color: #64748b; font-size: 15px; margin: 0;">Welcome, {{firstName}}! Just one click away.</p>
  </div>
  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 20px;">
    Thank you for requesting to join <strong>{{senderName}}</strong>. To make sure we have the right email address and keep your inbox secure, please confirm your subscription below.
  </p>
  <div style="text-align: center; margin: 32px 0;">
    <a href="{{confirmUrl}}" style="display: inline-block; background: #8BE600; color: #0B0B0B; font-weight: 700; font-size: 15px; text-decoration: none; padding: 14px 32px; border-radius: 12px; box-shadow: 0 2px 4px rgba(0,0,0,0.06);">
      Yes, confirm my subscription
    </a>
  </div>
  <p style="font-size: 13px; line-height: 1.6; color: #94a3b8; margin: 28px 0 0; text-align: center; border-top: 1px solid #f1f5f9; padding-top: 20px;">
    If you did not request this email, no action is needed and you won't hear from us again.
  </p>
</div>`,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'default-welcome',
    name: 'Welcome Email & Warm Greeting',
    subject: 'Welcome to AI Growth Skool! 🎉 Here is what to expect',
    category: 'onboarding',
    isDefault: true,
    htmlContent: `<div style="max-width: 600px; margin: 0 auto; font-family: sans-serif; background: #fff; padding: 32px; border-radius: 12px; border: 1px solid #e2e8f0;">
  <h1 style="color: #4f46e5; margin: 0 0 12px; font-size: 24px;">Welcome, {{firstName}}! 🌟</h1>
  <p style="color: #475569; font-size: 15px; line-height: 1.6;">We are so excited to have you join our community at AI Growth Skool.</p>
  <p style="color: #475569; font-size: 15px; line-height: 1.6;">Over the coming days, you will receive our highest-converting strategies, insights, and lessons directly to your inbox.</p>
  <div style="background: #f8fafc; border-left: 4px solid #6366f1; padding: 16px; margin: 24px 0; font-size: 14px; color: #334155;">
    <strong>Tip #1:</strong> Whitelist this email address so you never miss an update!
  </div>
  <p style="color: #64748b; font-size: 14px;">Cheers,<br/><strong>The AI Growth Skool Team</strong></p>
</div>`,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'default-newsletter',
    name: 'Weekly Growth Digest',
    subject: 'Weekly Strategy Digest: Accelerate Your Growth 🚀',
    category: 'newsletter',
    isDefault: true,
    htmlContent: `<div style="max-width: 600px; margin: 0 auto; font-family: sans-serif; background: #fff; padding: 32px; border-radius: 12px; border: 1px solid #e2e8f0;">
  <div style="text-align: center; border-bottom: 2px solid #f1f5f9; padding-bottom: 20px; margin-bottom: 24px;">
    <h1 style="color: #1e293b; margin: 0; font-size: 22px;">Weekly Growth Digest</h1>
    <p style="color: #64748b; font-size: 13px; margin-top: 4px;">Exclusive insights for {{firstName}}</p>
  </div>
  <p style="color: #334155; font-size: 15px; line-height: 1.6;">Here are 3 key takeaways from this week:</p>
  <ol style="color: #475569; font-size: 14px; line-height: 1.8;">
    <li>Focus on consistency over intensity.</li>
    <li>Build high-leverage workflows and automations.</li>
    <li>Directly communicate with your most engaged subscribers.</li>
  </ol>
  <p style="color: #64748b; font-size: 13px; margin-top: 32px; text-align: center;">
    <a href="{{unsubscribeUrl}}" style="color: #94a3b8;">Unsubscribe</a>
  </p>
</div>`,
    createdAt: new Date().toISOString(),
  },
];

const CATEGORY_TABS = [
  { id: 'all', label: 'All Templates' },
  { id: 'double-opt-in', label: 'Double Opt-In' },
  { id: 'newsletter', label: 'Newsletters' },
  { id: 'onboarding', label: 'Onboarding' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'announcement', label: 'Announcements' },
];

export default function TemplatesPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<Template[]>(DEFAULT_TEMPLATES);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');

  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<Template | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  useEffect(() => {
    fetchTemplates();
  }, []);

  const fetchTemplates = async () => {
    try {
      const res = await fetch('/api/templates');
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setTemplates([...DEFAULT_TEMPLATES, ...data.data]);
      }
    } catch (err) {
      console.error('Failed to load custom templates:', err);
    }
  };

  const handleDelete = async (templateId: string) => {
    const ok = await askConfirm({
      title: 'Delete this template?',
      description: 'Any forms or sequences referencing this template will revert to default settings.',
      confirmLabel: 'Delete Template',
      tone: 'danger',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/templates/${templateId}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success('Template deleted');
        fetchTemplates();
      } else {
        toast.error(data.error || 'Failed to delete template');
      }
    } catch {
      toast.error('Failed to delete template');
    }
  };

  const filteredTemplates = useMemo(() => {
    return templates.filter((tmpl) => {
      const matchesCategory = activeCategory === 'all' || tmpl.category === activeCategory;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        tmpl.name.toLowerCase().includes(q) ||
        tmpl.subject.toLowerCase().includes(q) ||
        tmpl.category.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [templates, activeCategory, search]);

  const categoryColor = (cat: string) => {
    switch (cat) {
      case 'double-opt-in':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'newsletter':
        return 'bg-purple-50 text-purple-800 border-purple-200';
      case 'onboarding':
        return 'bg-blue-50 text-blue-800 border-blue-200';
      case 'marketing':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'announcement':
        return 'bg-indigo-50 text-indigo-800 border-indigo-200';
      default:
        return 'bg-slate-100 text-slate-800 border-slate-300';
    }
  };

  return (
    <>
      <Header
        title="Email Templates"
        subtitle="Visual, code, or markdown responsive templates for campaigns, double opt-in, and workflows"
      />

      <div className="p-4 sm:p-6 lg:p-8 space-y-6 sm:space-y-8 max-w-7xl mx-auto w-full">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Template Library</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Build and customize responsive email layouts for campaigns and double opt-in verification.
            </p>
          </div>

          <Link
            href="/templates/create"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] shadow-xs transition-all active:scale-95 self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create in Builder</span>
          </Link>
        </div>

        {/* Filter and Search Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white p-2.5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
            {CATEGORY_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  activeCategory === tab.id
                    ? 'bg-[#8BE600] text-[#0B0B0B] font-bold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search templates..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600] focus:bg-white"
            />
          </div>
        </div>

        {/* Templates Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTemplates.map((tmpl) => (
            <div
              key={tmpl.id}
              className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between hover:shadow-md hover:border-slate-300 transition-all group"
            >
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${categoryColor(
                      tmpl.category
                    )}`}
                  >
                    {tmpl.category}
                  </span>
                  {tmpl.isDefault ? (
                    <span className="text-[10px] font-semibold text-slate-400">Starter Template</span>
                  ) : (
                    <span className="text-[10px] text-slate-400 font-medium">Custom</span>
                  )}
                </div>

                <div>
                  <h3 className="font-bold text-base text-slate-900 group-hover:text-slate-700 transition-colors line-clamp-1">
                    {tmpl.name}
                  </h3>
                  <p className="text-xs text-slate-500 font-normal truncate mt-1">
                    Subject: <strong>{tmpl.subject}</strong>
                  </p>
                </div>

                {/* Scaled Preview Box */}
                <div className="h-44 rounded-2xl bg-slate-50 border border-slate-100 overflow-hidden relative p-3 text-[11px] text-slate-400 select-none pointer-events-none">
                  <div
                    dangerouslySetInnerHTML={{
                      __html: sanitizeEmailHtml(
                        tmpl.htmlContent
                          .replace(/\{\{\s*firstName\s*\}\}/g, 'Alex')
                          .replace(/\{\{\s*email\s*\}\}/g, 'alex@example.com')
                          .replace(/\{\{\s*senderName\s*\}\}/g, 'AI Growth Skool')
                          .replace(/\{\{\s*confirmUrl\s*\}\}/g, '#')
                      ),
                    }}
                    style={{ transform: 'scale(0.60)', transformOrigin: 'top left', width: '166%' }}
                  />
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTemplate(tmpl);
                      setShowPreviewModal(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-400" />
                    <span>Preview</span>
                  </button>

                  <Link
                    href={tmpl.isDefault ? `/templates/create` : `/templates/${tmpl.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-slate-500" />
                    <span>{tmpl.isDefault ? 'Customize' : 'Edit'}</span>
                  </Link>
                </div>

                <div className="flex items-center gap-1">
                  {!tmpl.isDefault && (
                    <button
                      type="button"
                      onClick={() => handleDelete(tmpl.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Delete template"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <Link
                    href={`/campaigns/create?template=${tmpl.id}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-all shadow-2xs"
                  >
                    <span>Use</span>
                    <Send className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Preview Modal (Desktop / Mobile) */}
      <Modal
        open={showPreviewModal && !!previewTemplate}
        onClose={() => setShowPreviewModal(false)}
        title={previewTemplate?.name ?? 'Template preview'}
        description={`Subject: ${previewTemplate?.subject ?? ''}`}
        icon={<Eye />}
        size="xl"
      >
        <ModalBody className="bg-slate-100">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-slate-200 shadow-2xs">
              <button
                type="button"
                onClick={() => setPreviewDevice('desktop')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  previewDevice === 'desktop' ? 'bg-[#8BE600] text-[#0B0B0B]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDevice('mobile')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                  previewDevice === 'mobile' ? 'bg-[#8BE600] text-[#0B0B0B]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Mobile (375px)</span>
              </button>
            </div>
          </div>

          <div className="flex justify-center">
            <div
              className={`transition-all duration-200 w-full ${
                previewDevice === 'mobile' ? 'max-w-[375px]' : 'max-w-3xl'
              }`}
            >
              {previewTemplate && (
                <iframe
                  title="Template Preview"
                  sandbox="allow-same-origin"
                  srcDoc={sanitizeEmailHtml(
                    previewTemplate.htmlContent
                      .replace(/\{\{\s*firstName\s*\}\}/g, 'Alex')
                      .replace(/\{\{\s*email\s*\}\}/g, 'alex@example.com')
                      .replace(/\{\{\s*senderName\s*\}\}/g, process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit')
                      .replace(/\{\{\s*confirmUrl\s*\}\}/g, `${process.env.NEXT_PUBLIC_APP_URL || 'https://emailkit.online'}/confirm?c=demo`)
                  )}
                  className="w-full min-h-[500px] bg-white rounded-2xl shadow-sm border border-slate-200"
                />
              )}
            </div>
          </div>
        </ModalBody>
      </Modal>
    </>
  );
}
