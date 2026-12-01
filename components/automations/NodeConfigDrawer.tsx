'use client';

import React, { useEffect, useRef, useState } from 'react';
import { toast } from '@/lib/ui/feedback';
import {
  X,
  ChevronDown,
  Copy,
  Check,
  Globe,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Database,
  Eye,
  Save,
  Mail,
  Smartphone,
  Monitor,
  FileText,
} from 'lucide-react';
import { CanvasNodeData } from './types';
import { Modal, ModalBody } from '@/components/ui/Modal';
import { previewHtml as renderPreview } from '@/lib/email/render';
import { sanitizeEmailHtml } from '@/lib/email/sanitize';
import { EmailDraftEditor } from '@/components/editor/EmailDraftEditor';
import { useEmailDraft } from '@/components/editor/useEmailDraft';

export interface EmailTemplateItem {
  id: string;
  name: string;
  subject: string;
  htmlContent: string;
  category?: string;
}

interface NodeConfigDrawerProps {
  node: CanvasNodeData | null;
  onClose: () => void;
  onUpdate: (updatedNode: CanvasNodeData) => void;
  lists: Array<{ id: string; name: string }>;
  workflowId?: string;
  lastWebhookData?: any;
  templates?: EmailTemplateItem[];
  onRefreshTemplates?: () => void;
}

export function NodeConfigDrawer({
  node,
  onClose,
  onUpdate,
  lists,
  workflowId,
  lastWebhookData,
  templates = [],
  onRefreshTemplates,
}: NodeConfigDrawerProps) {
  const [copied, setCopied] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simulationResult, setSimulationResult] = useState<any>(null);

  // Email template assignment & preview state
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateSavedMsg, setTemplateSavedMsg] = useState(false);
  const [emailSourceMode, setEmailSourceMode] = useState<'template' | 'custom'>(() => {
    return node?.config?.templateId ? 'template' : 'custom';
  });

  useEffect(() => {
    if (node?.config?.templateId) {
      setEmailSourceMode('template');
    }
  }, [node?.id, node?.config?.templateId]);

  const isTemplateMode = emailSourceMode === 'template' || Boolean(node?.config?.templateId);

  if (!node) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const webhookUrl = workflowId
    ? `${origin}/api/automations/webhook/${workflowId}`
    : `${origin}/api/automations/webhook/[workflow-id]`;

  const handleCopyWebhookUrl = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSimulateWebhook = async () => {
    if (!workflowId) return;
    setSimulating(true);
    setSimulationResult(null);

    const testPayload = {
      name: 'Alex Johnson',
      email: 'alex.test@example.com',
      phone: '+1 (555) 345-6789',
      company: 'Acme Growth Labs',
      plan: 'pro_tier',
      source: 'lead_webhook',
      event: 'contact_form_submitted',
    };

    try {
      const res = await fetch(`/api/automations/webhook/${workflowId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testPayload),
      });
      const data = await res.json();
      setSimulationResult(data);
    } catch (err: any) {
      setSimulationResult({ success: false, error: err.message });
    } finally {
      setSimulating(false);
    }
  };

  const handleChange = (key: string, value: any) => {
    const updated = {
      ...node,
      config: {
        ...node.config,
        [key]: value,
      },
    };

    // If changing listId, update listName as well
    if (key === 'listId') {
      const selectedList = lists.find((l) => l.id === value);
      if (selectedList) {
        updated.config.listName = selectedList.name;
      }
    }

    onUpdate(updated);
  };

  // Switch between Pre-Saved Template and Custom Email modes
  const handleSwitchEmailMode = (mode: 'template' | 'custom') => {
    setEmailSourceMode(mode);
    if (mode === 'custom') {
      onUpdate({
        ...node,
        config: {
          ...node.config,
          templateId: undefined,
          templateName: undefined,
        },
      });
    }
  };

  // Handle selecting a pre-saved email template
  const handleSelectTemplate = (templateId: string) => {
    if (!templateId) {
      handleSwitchEmailMode('custom');
      return;
    }

    const tpl = templates.find((t) => t.id === templateId);
    if (tpl) {
      setEmailSourceMode('template');
      onUpdate({
        ...node,
        config: {
          ...node.config,
          templateId: tpl.id,
          templateName: tpl.name,
          emailSubject: tpl.subject,
          emailBody: tpl.htmlContent,
        },
      });
    }
  };

  // Save current subject + body as a new template in DB
  const handleSaveAsNewTemplate = async () => {
    const subject = node.config.emailSubject?.trim();
    const htmlContent = node.config.emailBody?.trim();
    const name = node.config.description?.trim() || subject || 'Automation Email Template';

    if (!subject || !htmlContent) {
      toast.warning('Subject and email content are required to save as a template');
      return;
    }

    setSavingTemplate(true);
    setTemplateSavedMsg(false);

    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          subject,
          htmlContent,
          category: 'automation',
        }),
      });

      const data = await res.json();
      if (data.success && data.data) {
        setTemplateSavedMsg(true);
        setTimeout(() => setTemplateSavedMsg(false), 3000);
        onRefreshTemplates?.();

        // Assign newly created template and set mode to template
        setEmailSourceMode('template');
        onUpdate({
          ...node,
          config: {
            ...node.config,
            templateId: data.data.id,
            templateName: data.data.name,
            emailSubject: subject,
            emailBody: htmlContent,
          },
        });
      } else {
        toast.error(data.error || 'Failed to save template');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error saving template');
    } finally {
      setSavingTemplate(false);
    }
  };

  const title = `Configure ${node.title || node.type}`;

  // Rendered preview HTML with sample merge values
  const selectedTemplate = templates.find((t) => t.id === node.config.templateId);
  const emailContentForPreview = node.config.emailBody || selectedTemplate?.htmlContent || '';
  const previewHtml = emailContentForPreview ? renderPreview(emailContentForPreview) : '';

  return (
    <>
      <div className="w-80 sm:w-88 shrink-0 bg-white border-l border-slate-200/90 shadow-2xl flex flex-col h-full z-20 animate-in slide-in-from-right duration-200">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-800">{title}</h3>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs text-slate-700">
          {/* Description Field (Common to all) */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Description
            </label>
            <input
              type="text"
              value={node.config.description || ''}
              onChange={(e) => handleChange('description', e.target.value)}
              placeholder="e.g., Welcome — day 1"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all placeholder:text-slate-400"
            />
          </div>

          {/* EMAIL Config (Mutually Exclusive: Pre-saved Template OR Custom Email) */}
          {node.type === 'EMAIL' && (
            <div className="space-y-4">
              {/* Email Source Toggle */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Email Type
                </label>
                <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl gap-1 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => handleSwitchEmailMode('template')}
                    className={`py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      isTemplateMode
                        ? 'bg-white text-purple-700 shadow-xs border border-purple-200/60'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Pre-Saved</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchEmailMode('custom')}
                    className={`py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                      !isTemplateMode
                        ? 'bg-white text-purple-700 shadow-xs border border-purple-200/60'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Custom Email</span>
                  </button>
                </div>
              </div>

              {/* Mode 1: Pre-Saved Template ONLY */}
              {isTemplateMode ? (
                <div className="space-y-3 pt-0.5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        Pre-Saved Template
                      </label>
                      {emailContentForPreview && (
                        <button
                          type="button"
                          onClick={() => setShowPreviewModal(true)}
                          className="text-[11px] text-purple-600 hover:text-purple-700 font-semibold flex items-center gap-1 transition-colors"
                          title="Preview rendered email"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </button>
                      )}
                    </div>

                    <div className="relative">
                      <select
                        value={node.config.templateId || ''}
                        onChange={(e) => handleSelectTemplate(e.target.value)}
                        className="w-full appearance-none px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all pr-8 text-slate-800 font-medium"
                      >
                        <option value="">-- Select a Pre-Saved Template --</option>
                        {templates.length > 0 ? (
                          templates.map((tpl) => (
                            <option key={tpl.id} value={tpl.id}>
                              {tpl.name}
                            </option>
                          ))
                        ) : (
                          <option disabled value="">
                            No templates found (create one in Templates)
                          </option>
                        )}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  {node.config.templateId && (node.config.templateName || selectedTemplate?.name) ? (
                    <div className="p-3 bg-emerald-50/80 rounded-xl border border-emerald-200/70 space-y-2.5 overflow-hidden">
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-1.5 text-xs text-emerald-800 font-semibold min-w-0 flex-1">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="truncate">
                            {node.config.templateName || selectedTemplate?.name}
                          </span>
                        </div>
                        <span className="shrink-0 text-[10px] uppercase font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md whitespace-nowrap">
                          Selected
                        </span>
                      </div>

                      {(node.config.emailSubject || selectedTemplate?.subject) && (
                        <div className="text-[11px] text-slate-700 bg-white/90 p-2.5 rounded-lg border border-emerald-100 space-y-0.5">
                          <span className="font-semibold text-slate-500 block text-[10px] uppercase tracking-wider">
                            Subject
                          </span>
                          <p className="font-medium text-slate-900 leading-snug">
                            {node.config.emailSubject || selectedTemplate?.subject}
                          </p>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => setShowPreviewModal(true)}
                          className="text-xs text-purple-700 hover:text-purple-800 font-semibold flex items-center gap-1 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview Design</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSwitchEmailMode('custom')}
                          className="text-[11px] text-slate-500 hover:text-rose-600 font-medium transition-colors"
                        >
                          Switch to Custom
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 text-center space-y-1">
                      <p className="text-[11px] text-slate-600 font-medium">No template selected</p>
                      <p className="text-[10px] text-slate-400">
                        Choose a pre-saved template above to use in this automation step.
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                /* Mode 2: Custom Email ONLY (Custom Subject, From Name, Content Editor) */
                <div className="space-y-4 pt-0.5">
                  {/* Email Subject */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      <span className="text-rose-500 font-bold mr-1">*</span>Email Subject
                    </label>
                    <input
                      type="text"
                      value={node.config.emailSubject || ''}
                      onChange={(e) => handleChange('emailSubject', e.target.value)}
                      placeholder="e.g. Welcome {{firstName}}! Thanks for reaching out"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all"
                    />
                  </div>

                  {/* From Name */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      From Name
                    </label>
                    <input
                      type="text"
                      value={node.config.fromName || ''}
                      onChange={(e) => handleChange('fromName', e.target.value)}
                      placeholder="e.g. Alex from EmailKit"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all"
                    />
                  </div>

                  {/* Email Content */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Email Content (HTML / Markdown)
                      </label>
                      {node.config.emailBody && (
                        <button
                          type="button"
                          onClick={() => setShowPreviewModal(true)}
                          className="text-[10px] text-slate-500 hover:text-slate-800 underline"
                        >
                          View Live Preview
                        </button>
                      )}
                    </div>
                    <WorkflowEmailBody
                      key={node.id}
                      value={node.config.emailBody || ''}
                      onChange={(html) => handleChange('emailBody', html)}
                    />

                    {/* Save as New Template Button */}
                    <div className="mt-2 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={handleSaveAsNewTemplate}
                        disabled={savingTemplate || !node.config.emailSubject || !node.config.emailBody}
                        className="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-40"
                        title="Save current email as a reusable pre-saved template"
                      >
                        {savingTemplate ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Save className="w-3 h-3 text-purple-600" />
                        )}
                        <span>Save as Pre-Saved Template</span>
                      </button>

                      {templateSavedMsg && (
                        <span className="text-[11px] font-medium text-emerald-600 animate-in fade-in">
                          ✓ Saved!
                        </span>
                      )}
                    </div>

                    {/* Merge Tags Guide */}
                    <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200/80 rounded-xl text-[10px] text-slate-500 space-y-1">
                      <span className="font-semibold text-slate-700 block">Available Merge Tags:</span>
                      <div>
                        <code>{'{{firstName}}'}</code>, <code>{'{{lastName}}'}</code>, <code>{'{{email}}'}</code>, <code>{'{{phone}}'}</code>
                      </div>
                      <div>
                        Any captured webhook field: <code>{'{{company}}'}</code>, <code>{'{{plan}}'}</code>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TRIGGER Config (Incoming Webhook & Events) */}
          {node.type === 'TRIGGER' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Trigger Event
                </label>
                <select
                  value={node.config.triggerType || 'WEBHOOK_RECEIVED'}
                  onChange={(e) => handleChange('triggerType', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500/20"
                >
                  <option value="WEBHOOK_RECEIVED">
                    🌐 Incoming Webhook (Capture Leads, Forms, CRM, Stripe)
                  </option>
                  <option value="SUBSCRIBER_CREATED">👤 Contact Subscribed / Added</option>
                  <option value="TAG_ADDED">🏷️ Tag Added to Contact</option>
                  <option value="FORM_SUBMITTED">📝 Embedded Form Submitted</option>
                </select>
              </div>

              {node.config.triggerType === 'TAG_ADDED' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Which tag</label>
                  <select
                    value={node.config.tagId || ''}
                    onChange={(e) => handleChange('tagId', e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-purple-500/20"
                  >
                    <option value="">Any tag</option>
                    {lists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Inbound Webhook Details Box */}
              <div className="p-3.5 bg-purple-50/60 border border-purple-200/80 rounded-2xl space-y-3">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-purple-600" />
                  <span className="text-xs font-bold text-purple-950">
                    Catch Webhook Endpoint
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Your Webhook URL
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={webhookUrl}
                      className="w-full px-2.5 py-1.5 text-[11px] font-mono bg-white border border-purple-200 rounded-lg text-slate-800 select-all"
                    />
                    <button
                      type="button"
                      onClick={handleCopyWebhookUrl}
                      className="px-2.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg flex items-center gap-1 text-[11px] font-semibold transition-all shrink-0 active:scale-95 shadow-xs"
                      title="Copy Webhook URL"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                {/* Captured Data Guide */}
                <div className="bg-white/90 p-2.5 rounded-xl border border-purple-100 text-[11px] text-slate-600 space-y-1">
                  <div className="font-bold text-slate-800 flex items-center gap-1">
                    <Database className="w-3 h-3 text-purple-600" />
                    <span>Auto-Captured Contact Fields:</span>
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-slate-500 pl-0.5">
                    <li><span className="font-semibold text-slate-700">email</span>: Creates/updates contact profile</li>
                    <li><span className="font-semibold text-slate-700">name</span>: Splits into firstName & lastName</li>
                    <li><span className="font-semibold text-slate-700">phone</span>: Stored as contact phone number</li>
                    <li><span className="font-semibold text-slate-700">all other fields</span>: Stored in customFields & merge tags</li>
                  </ul>
                </div>

                {/* Live Test Trigger Button */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={handleSimulateWebhook}
                    disabled={simulating}
                    className="w-full py-2 px-3 bg-white hover:bg-purple-50 text-purple-700 border border-purple-200 font-semibold rounded-xl flex items-center justify-center gap-2 shadow-2xs transition-all active:scale-95 disabled:opacity-50"
                  >
                    {simulating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Test Incoming Webhook</span>
                  </button>

                  {simulationResult && (
                    <div
                      className={`mt-2 p-2.5 rounded-xl border text-[11px] ${
                        simulationResult.success
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        {simulationResult.success ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        )}
                        <span>
                          {simulationResult.success
                            ? 'Webhook Captured & Contact Saved!'
                            : 'Test Failed'}
                        </span>
                      </div>
                      {simulationResult.contact && (
                        <div className="mt-1 font-mono text-[10px] text-emerald-700">
                          {simulationResult.contact.name} ({simulationResult.contact.email}) • Phone: {simulationResult.contact.phone || 'N/A'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Last Webhook Inspector */}
              {lastWebhookData && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-[11px] font-bold text-slate-700 block mb-1">
                    Last Captured Webhook Data:
                  </span>
                  <pre className="p-2 bg-slate-900 text-slate-100 rounded-lg text-[10px] font-mono overflow-x-auto max-h-40">
                    {JSON.stringify(lastWebhookData, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* ADD TO LIST Config */}
          {node.type === 'ADD_TO_LIST' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  <span className="text-rose-500 font-bold mr-1">*</span>List
                </label>
                <div className="relative">
                  <select
                    value={node.config.listId || ''}
                    onChange={(e) => handleChange('listId', e.target.value)}
                    className="w-full appearance-none px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all pr-8 text-slate-800"
                  >
                    <option value="">Select a list...</option>
                    {lists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Select which list to add the contact to
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  <span className="text-rose-500 font-bold mr-1">*</span>Subscription Status
                </label>
                <div className="relative">
                  <select
                    value={node.config.subscriptionStatus || 'Subscribed'}
                    onChange={(e) => handleChange('subscriptionStatus', e.target.value)}
                    className="w-full appearance-none px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all pr-8 text-slate-800"
                  >
                    <option value="Subscribed">Subscribed</option>
                    <option value="Unsubscribed">Unsubscribed</option>
                    <option value="Cleaned">Cleaned</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  The status to assign when adding to the list
                </p>
              </div>
            </>
          )}

          {/* LIST STATUS Config */}
          {node.type === 'LIST_STATUS' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                <span className="text-rose-500 font-bold mr-1">*</span>Target List
              </label>
              <div className="relative">
                <select
                  value={node.config.listId || ''}
                  onChange={(e) => handleChange('listId', e.target.value)}
                  className="w-full appearance-none px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all pr-8 text-slate-800"
                >
                  <option value="">Select a list...</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Evaluates whether contact is Not in List, Active, or Non-Active
              </p>
            </div>
          )}

          {/* REMOVE FROM LIST Config */}
          {node.type === 'REMOVE_FROM_LIST' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                <span className="text-rose-500 font-bold mr-1">*</span>List to Remove From
              </label>
              <div className="relative">
                <select
                  value={node.config.listId || ''}
                  onChange={(e) => handleChange('listId', e.target.value)}
                  className="w-full appearance-none px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all pr-8 text-slate-800"
                >
                  <option value="">Select a list...</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Contact will be detached from this list/tag
              </p>
            </div>
          )}

          {/* FILTER Config */}
          {node.type === 'FILTER' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Filter Field
                </label>
                <select
                  value={node.config.filterField || 'status'}
                  onChange={(e) => handleChange('filterField', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                >
                  <option value="status">Subscriber Status</option>
                  <option value="phone">Has Phone Number</option>
                  <option value="email">Email</option>
                  <option value="engagementScore">Engagement Stars (1-5)</option>
                  <option value="plan">Captured Plan (Custom Field)</option>
                  <option value="company">Company (Custom Field)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Operator
                </label>
                <select
                  value={node.config.filterOperator || 'equals'}
                  onChange={(e) => handleChange('filterOperator', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                >
                  <option value="equals">Equals</option>
                  <option value="not_equals">Does Not Equal</option>
                  <option value="contains">Contains</option>
                  <option value="greater_than">Greater Than</option>
                  <option value="less_than">Less Than</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Value
                </label>
                <input
                  type="text"
                  value={node.config.filterValue || ''}
                  onChange={(e) => handleChange('filterValue', e.target.value)}
                  placeholder="e.g. SUBSCRIBED or pro_tier"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          )}

          {/* DELAY Config */}
          {node.type === 'DELAY' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Delay Duration
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    value={node.config.delayAmount || 1}
                    onChange={(e) => handleChange('delayAmount', parseInt(e.target.value) || 1)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  />
                  <select
                    value={node.config.delayUnit || 'days'}
                    onChange={(e) => handleChange('delayUnit', e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                  >
                    <option value="minutes">Minutes</option>
                    <option value="hours">Hours</option>
                    <option value="days">Days</option>
                    <option value="weeks">Weeks</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* A/B TEST Config */}
          {node.type === 'AB_TEST' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Split Distribution: {node.config.splitPercent || 50}% / {100 - (node.config.splitPercent || 50)}%
                </label>
                <input
                  type="range"
                  min="10"
                  max="90"
                  step="5"
                  value={node.config.splitPercent || 50}
                  onChange={(e) => handleChange('splitPercent', parseInt(e.target.value))}
                  className="w-full accent-purple-600"
                />
              </div>
            </div>
          )}

          {/* WEBHOOK Config (Outgoing HTTP call) */}
          {node.type === 'WEBHOOK' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Endpoint URL
                </label>
                <input
                  type="url"
                  value={node.config.webhookUrl || ''}
                  onChange={(e) => handleChange('webhookUrl', e.target.value)}
                  placeholder="https://api.example.com/lead-sync"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  HTTP Method
                </label>
                <select
                  value={node.config.webhookMethod || 'POST'}
                  onChange={(e) => handleChange('webhookMethod', e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl"
                >
                  <option value="POST">POST (Sends full contact payload)</option>
                  <option value="GET">GET</option>
                </select>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Rendered Email Preview Modal */}
      <Modal
        open={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        title={node.config.emailSubject || 'Email preview'}
        description="Preview with sample contact data (Alex Smith)"
        size="xl"
        headerExtra={
          /* Desktop / Mobile toggle */
          <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200/60">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              className={`p-1.5 rounded-md text-xs transition-colors ${
                previewDevice === 'desktop'
                  ? 'bg-white shadow-xs text-slate-900 font-semibold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Desktop Preview"
              aria-label="Desktop preview"
              aria-pressed={previewDevice === 'desktop'}
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              className={`p-1.5 rounded-md text-xs transition-colors ${
                previewDevice === 'mobile'
                  ? 'bg-white shadow-xs text-slate-900 font-semibold'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
              title="Mobile Preview"
              aria-label="Mobile preview"
              aria-pressed={previewDevice === 'mobile'}
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        }
      >
        <ModalBody className="bg-slate-50/70 flex justify-center">
          <div
            className={`bg-white rounded-xl shadow-xs border border-slate-200/80 p-6 transition-all ${
              previewDevice === 'mobile' ? 'w-[360px]' : 'w-full max-w-xl'
            }`}
            dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(previewHtml) }}
          />
        </ModalBody>
      </Modal>
    </>
  );
}

/** Workflow email body, edited with the same Email Draft module as campaigns and sequences. */
function WorkflowEmailBody({ value, onChange }: { value: string; onChange: (html: string) => void }) {
  const draft = useEmailDraft({ html: value });
  const synced = useRef(value);

  // Picking a template replaces the body from outside the editor.
  useEffect(() => {
    if (value !== synced.current) {
      synced.current = value;
      draft.load(value);
    }
  }, [value, draft]);

  useEffect(() => {
    if (draft.html !== synced.current) {
      synced.current = draft.html;
      onChange(draft.html);
    }
  }, [draft.html, onChange]);

  return <EmailDraftEditor draft={draft} rows={8} compact showPreview={false} accentClass="text-purple-600" />;
}
