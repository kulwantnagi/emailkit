'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import { askConfirm, toast } from '@/lib/ui/feedback';
import { EmailDraftEditor } from '@/components/editor/EmailDraftEditor';
import { useEmailDraft } from '@/components/editor/useEmailDraft';
import { previewHtml } from '@/lib/email/render';
import {
  ArrowLeft,
  Eye,
  Send,
  Save,
  Trash2,
  Copy,
  Check,
  Smartphone,
  Monitor,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  FileCode,
  Tag,
  Info,
  CheckSquare,
} from 'lucide-react';

export interface TemplateData {
  id?: string;
  name: string;
  subject: string;
  category: string;
  htmlContent: string;
  designJson?: any;
}

interface TemplateBuilderProps {
  initialData?: TemplateData | null;
  mode: 'create' | 'edit';
}

const CATEGORIES = [
  { id: 'double-opt-in', label: 'Double Opt-In', desc: 'Subscription confirmation email', color: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { id: 'newsletter', label: 'Newsletter', desc: 'Regular digests and weekly updates', color: 'bg-purple-50 text-purple-800 border-purple-200' },
  { id: 'onboarding', label: 'Onboarding', desc: 'Welcome sequences and getting started', color: 'bg-blue-50 text-blue-800 border-blue-200' },
  { id: 'marketing', label: 'Marketing', desc: 'Promotions, offers and announcements', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { id: 'announcement', label: 'Announcement', desc: 'Product releases and company updates', color: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  { id: 'transactional', label: 'Transactional', desc: 'Notifications and operational emails', color: 'bg-slate-100 text-slate-800 border-slate-300' },
];

const MERGE_TAGS = [
  { tag: '{{firstName}}', label: 'First Name', example: 'Alex' },
  { tag: '{{email}}', label: 'Email Address', example: 'alex@example.com' },
  { tag: '{{senderName}}', label: 'Sender Name', example: 'AI Growth Skool' },
  { tag: '{{confirmUrl}}', label: 'Confirmation Link (Double Opt-In)', example: 'https://.../api/confirm?c=...' },
  { tag: '{{unsubscribeUrl}}', label: 'Unsubscribe URL', example: 'https://.../unsubscribe?c=...' },
  { tag: '{{preferencesUrl}}', label: 'Preferences URL', example: 'https://.../preferences?c=...' },
];

const DEFAULT_STARTER_HTML = `<div style="max-width: 600px; margin: 0 auto; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #ffffff; padding: 36px 28px; border-radius: 16px; border: 1px solid #e2e8f0; color: #334155;">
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
</div>`;

export function TemplateBuilder({ initialData, mode }: TemplateBuilderProps) {
  const router = useRouter();

  const [name, setName] = useState(initialData?.name || '');
  const [subject, setSubject] = useState(initialData?.subject || '');
  const [category, setCategory] = useState(initialData?.category || 'double-opt-in');
  const draft = useEmailDraft({
    html: initialData?.htmlContent || DEFAULT_STARTER_HTML,
  });

  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [copiedTag, setCopiedTag] = useState<string | null>(null);

  // Preview modal
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  // Test email modal
  const [showTestModal, setShowTestModal] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const copyToClipboard = (tag: string) => {
    navigator.clipboard.writeText(tag);
    setCopiedTag(tag);
    setTimeout(() => setCopiedTag(null), 2000);
    toast.success(`Copied ${tag} to clipboard`);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast.warning('Please enter a template name.');
      return;
    }
    if (!subject.trim()) {
      toast.warning('Please specify a default subject line.');
      return;
    }
    const htmlContent = draft.html;
    if (!htmlContent.trim()) {
      toast.warning('Template content cannot be empty.');
      return;
    }

    setIsSaving(true);
    try {
      const url = mode === 'edit' && initialData?.id ? `/api/templates/${initialData.id}` : '/api/templates';
      const method = mode === 'edit' ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          subject: subject.trim(),
          category,
          htmlContent,
          designJson: null,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save template');
      }

      toast.success(mode === 'edit' ? 'Template updated successfully!' : 'Template created successfully!');
      router.push('/templates');
    } catch (err: any) {
      toast.error(err.message || 'Error saving template');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialData?.id) return;
    const ok = await askConfirm({
      title: 'Delete this template?',
      description: 'Any forms or automations referencing this template will revert to default settings.',
      confirmLabel: 'Delete Template',
      tone: 'danger',
    });
    if (!ok) return;

    setIsDeleting(true);
    try {
      const res = await fetch(`/api/templates/${initialData.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete template');
      }
      toast.success('Template deleted');
      router.push('/templates');
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete template');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSendTest = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail.trim())) {
      setTestResult({ success: false, message: 'Enter a valid email address to send the test to.' });
      return;
    }

    setIsSendingTest(true);
    setTestResult(null);

    try {
      const res = await fetch('/api/settings/email/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toEmail: testEmail.trim(),
          subject: subject || name || 'Template Test',
          html: previewHtml(draft.html),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setTestResult({ success: true, message: data.message });
      } else {
        setTestResult({ success: false, message: data.error || 'Failed to send test email' });
      }
    } catch (e: any) {
      setTestResult({ success: false, message: e.message || 'Error sending test' });
    } finally {
      setIsSendingTest(false);
    }
  };

  const activeCategoryInfo = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];

  return (
    <>
      <Header
        title={mode === 'edit' ? `Edit Template: ${name || 'Template'}` : 'New Email Template'}
        subtitle="Visual, code, or markdown builder for responsive email templates"
      />

      <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-6 sm:space-y-8">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Link
            href="/templates"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Templates</span>
          </Link>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowPreviewModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-slate-500" />
              <span>Preview</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTestModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-all cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-indigo-600" />
              <span>Send Test</span>
            </button>

            {mode === 'edit' && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-[#0B0B0B] bg-[#8BE600] hover:bg-[#7cd300] disabled:opacity-50 rounded-xl shadow-xs transition-all active:scale-95 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B0B0B]" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>{mode === 'edit' ? 'Update Template' : 'Save Template'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Builder Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Editing Column (2 cols) */}
          <div className="lg:col-span-2 space-y-6">
            {/* Template Header Settings Card */}
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div>
                <label htmlFor="template-name" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Template Name (Internal)
                </label>
                <input
                  id="template-name"
                  type="text"
                  placeholder="e.g. Double Opt-in Confirmation Email"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600] focus:bg-white font-medium"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="template-subject" className="text-xs font-bold text-slate-700">
                    Default Subject Line
                  </label>
                  <span className="text-[11px] text-slate-400">Supports variables like {'{{firstName}}'}</span>
                </div>
                <input
                  id="template-subject"
                  type="text"
                  placeholder="e.g. Please confirm your subscription to {{senderName}}"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600] focus:bg-white font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Category</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        category === cat.id
                          ? 'border-[#8BE600] bg-[#8BE600]/10 ring-2 ring-[#8BE600]/40'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <p className="text-xs font-bold text-slate-900">{cat.label}</p>
                      <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">{cat.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Email Draft Editor Card */}
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
              <EmailDraftEditor
                draft={draft}
                rows={18}
                title="Email Template Body & Layout"
                showPreview={true}
                accentClass="text-[#1B3600]"
              />
            </div>
          </div>

          {/* Right Sidebar Column (1 col) */}
          <div className="space-y-6">
            {/* Category & Status Info Card */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center gap-2">
                <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${activeCategoryInfo.color}`}>
                  {activeCategoryInfo.label}
                </span>
                <span className="text-xs text-slate-400">• Ready for deployment</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                This template can be called when configuring double opt-in forms, in campaigns, or within automated sequences.
              </p>
            </div>

            {/* Double Opt-In Special Features */}
            {category === 'double-opt-in' && (
              <div className="bg-[#8BE600]/10 border border-[#8BE600]/30 p-5 rounded-2xl space-y-2.5">
                <div className="flex items-center gap-2 text-[#1B3600]">
                  <Sparkles className="w-4 h-4 shrink-0 text-[#518a00]" />
                  <h4 className="text-xs font-bold uppercase tracking-wider">Double Opt-In Ready</h4>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Use the variable <code className="bg-white/80 px-1 py-0.5 rounded text-[11px] font-mono font-bold text-slate-900">{'{{confirmUrl}}'}</code> anywhere in your buttons or links.
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  💡 <em>If you omit the variable, the system will automatically inject an optimized confirmation CTA button before the footer.</em>
                </p>
              </div>
            )}

            {/* Personalization Merge Variables Helper */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">Merge Variables</h4>
                <span className="text-[11px] text-slate-400">Click to copy</span>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Personalize your subject line and email body with subscriber details:
              </p>
              <div className="space-y-2">
                {MERGE_TAGS.map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => copyToClipboard(item.tag)}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl border border-slate-100 hover:border-slate-300 bg-slate-50 hover:bg-white text-left transition-all group cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-mono font-bold text-slate-800">{item.tag}</p>
                      <p className="text-[10px] text-slate-500">{item.label}</p>
                    </div>
                    <span className="text-slate-400 group-hover:text-slate-800">
                      {copiedTag === item.tag ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Template Best Practices */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2.5">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-slate-400" />
                <span>Deliverability Tips</span>
              </h4>
              <ul className="text-xs text-slate-600 space-y-1.5 list-disc list-inside leading-relaxed">
                <li>Keep subject lines under 60 characters for mobile display.</li>
                <li>Avoid spam-trigger words like FREE, $$$ or all-caps.</li>
                <li>Always provide clear CTA buttons with high contrast.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Preview Modal (Desktop / Mobile) */}
      <Modal
        open={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        title="Template preview"
        description="Inspect how this template renders across devices"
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
            <span className="text-xs text-slate-500 font-medium truncate max-w-xs">
              Subject: <strong>{subject || '(No subject specified)'}</strong>
            </span>
          </div>

          <div className="flex justify-center">
            <div
              className={`transition-all duration-200 w-full ${
                previewDevice === 'mobile' ? 'max-w-[375px]' : 'max-w-3xl'
              }`}
            >
              <iframe
                title="Email Live Preview"
                srcDoc={previewHtml(draft.html)}
                className="w-full min-h-[500px] bg-white rounded-2xl shadow-sm border border-slate-200"
              />
            </div>
          </div>
        </ModalBody>
      </Modal>

      {/* Send Test Email Modal */}
      <Modal
        open={showTestModal}
        onClose={() => {
          setShowTestModal(false);
          setTestResult(null);
        }}
        title="Send test email"
        description="Deliver a live test message to your inbox using this template"
        icon={<Send />}
        size="md"
      >
        <ModalBody className="space-y-4">
          <div>
            <label htmlFor="test-recipient" className="block text-xs font-bold text-slate-700 mb-1.5">
              Recipient Email
            </label>
            <input
              id="test-recipient"
              type="email"
              placeholder="you@example.com"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#8BE600] focus:bg-white"
            />
          </div>

          {testResult && (
            <div
              role="status"
              className={`p-3.5 rounded-xl text-xs flex items-start gap-2 ${
                testResult.success
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="break-words min-w-0">{testResult.message}</span>
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <button
            type="button"
            onClick={() => setShowTestModal(false)}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSendTest}
            disabled={isSendingTest}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] disabled:opacity-50"
          >
            {isSendingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Send Test</span>
          </button>
        </ModalFooter>
      </Modal>
    </>
  );
}
