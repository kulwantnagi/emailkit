'use client';

import React, { useState, useEffect } from 'react';
import { FormInput, AlertCircle, Layers, Tag as TagIcon, Check } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';

interface FormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  form?: any | null;
}

export function FormModal({ isOpen, onClose, onSaved, form }: FormModalProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState('INLINE');
  const [title, setTitle] = useState('Join the weekly newsletter');
  const [description, setDescription] = useState('Get the best marketing tips delivered straight to your inbox.');
  const [buttonText, setButtonText] = useState('Subscribe Now');
  const [successMessage, setSuccessMessage] = useState('Thank you for subscribing! Check your inbox.');
  const [redirectUrl, setRedirectUrl] = useState('');
  const [tagId, setTagId] = useState('');
  const [doubleOptIn, setDoubleOptIn] = useState(false);
  const [optInTemplateId, setOptInTemplateId] = useState('');
  const [optInSubject, setOptInSubject] = useState('');
  const [optInHeading, setOptInHeading] = useState('');
  const [optInMessage, setOptInMessage] = useState('');
  const [optInButtonText, setOptInButtonText] = useState('');
  const [tags, setTags] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchTags();
      fetchTemplates();
      if (form) {
        setName(form.name || '');
        setType(form.type || 'INLINE');
        setTitle(form.title || '');
        setDescription(form.description || '');
        setButtonText(form.buttonText || 'Subscribe');
        setSuccessMessage(form.successMessage || 'Thank you for subscribing!');
        setRedirectUrl(form.redirectUrl || '');
        setTagId(form.tagId || '');
        setDoubleOptIn(Boolean(form.doubleOptIn));
        setOptInTemplateId(form.optInTemplateId || '');
        setOptInSubject(form.optInSubject || '');
        setOptInHeading(form.optInHeading || '');
        setOptInMessage(form.optInMessage || '');
        setOptInButtonText(form.optInButtonText || '');
      } else {
        setDoubleOptIn(false);
        setOptInTemplateId('');
        setOptInSubject('');
        setOptInHeading('');
        setOptInMessage('');
        setOptInButtonText('');
        setName('');
        setType('INLINE');
        setTitle('Join the weekly newsletter');
        setDescription('Get the best marketing tips delivered straight to your inbox.');
        setButtonText('Subscribe Now');
        setSuccessMessage('Thank you for subscribing! Check your inbox.');
        setRedirectUrl('');
        setTagId('');
      }
    }
  }, [isOpen, form]);

  const fetchTemplates = async () => {
    try {
      const res = await fetch('/api/templates');
      const data = await res.json();
      if (data.success && data.data) {
        setTemplates(data.data);
      }
    } catch (e) {
      console.error('Failed to load templates:', e);
    }
  };

  const fetchTags = async () => {
    try {
      const res = await fetch('/api/tags');
      const data = await res.json();
      if (data.success && data.data) {
        setTags(data.data);
      }
    } catch (e) {
      console.error('Failed to load tags:', e);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please provide a form name');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const url = form ? `/api/forms/${form.id}` : '/api/forms';
      const method = form ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          type,
          title: title.trim(),
          description: description.trim() || null,
          buttonText: buttonText.trim(),
          successMessage: successMessage.trim(),
          redirectUrl: redirectUrl.trim() || null,
          tagId: tagId || null,
          doubleOptIn,
          optInTemplateId: doubleOptIn ? optInTemplateId || null : null,
          optInSubject: doubleOptIn ? optInSubject.trim() || null : null,
          optInHeading: doubleOptIn ? optInHeading.trim() || null : null,
          optInMessage: doubleOptIn ? optInMessage.trim() || null : null,
          optInButtonText: doubleOptIn ? optInButtonText.trim() || null : null,
        }),
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // Fallback if response is not JSON
      }

      if (res.ok && data?.success) {
        onSaved();
        onClose();
      } else {
        setError(data?.error || `Failed to save form (Status: ${res.status})`);
      }
    } catch (err: any) {
      setError(err?.message || 'Error saving form. Please check your connection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      dismissible={!saving}
      title={form ? 'Edit form' : 'Create embeddable form'}
      description="Kit-style inline, popup, or slide-in lead capture form"
      icon={<FormInput />}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="modal-form">
        <ModalBody className="space-y-4">
          {error && (
            <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 border border-rose-100 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Form Type Selection */}
          <fieldset>
            <legend className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Form Format
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {[
                { id: 'INLINE', title: 'Inline Embed', desc: 'Directly in blog or page content' },
                { id: 'MODAL', title: 'Modal Popup', desc: 'Centered overlay popup' },
                { id: 'SLIDE_IN', title: 'Slide-in', desc: 'Floats at bottom corner' },
              ].map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => setType(opt.id)}
                  aria-pressed={type === opt.id}
                  className={`p-3 rounded-2xl border text-left transition-all ${
                    type === opt.id
                      ? 'border-[#8BE600] bg-[#8BE600]/10 ring-2 ring-[#8BE600]'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <p className="text-xs font-bold text-slate-900">{opt.title}</p>
                  <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">{opt.desc}</p>
                </button>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="form-name" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Internal Form Name
            </label>
            <input
              id="form-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Blog Sidebar Newsletter Form"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="form-title" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Headline Title
              </label>
              <input
                id="form-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Subscribe to our newsletter"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent"
              />
            </div>

            <div>
              <label htmlFor="form-button-text" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Button Text
              </label>
              <input
                id="form-button-text"
                type="text"
                required
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
                placeholder="Subscribe"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent"
              />
            </div>
          </div>

          <div>
            <label htmlFor="form-description" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Description / Value Proposition
            </label>
            <textarea
              id="form-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Join 10,000+ creators getting our weekly actionable advice."
              className="w-full px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="form-tag" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Auto-Assign Tag to Subscribers
              </label>
              <select
                id="form-tag"
                value={tagId}
                onChange={(e) => setTagId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent bg-white"
              >
                <option value="">-- No Tag (General List) --</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="form-redirect-url" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Redirect URL (Optional)
              </label>
              <input
                id="form-redirect-url"
                type="text"
                value={redirectUrl}
                onChange={(e) => setRedirectUrl(e.target.value)}
                placeholder="https://yoursite.com/thank-you"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={doubleOptIn}
              onChange={(e) => setDoubleOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#518a00]"
            />
            <span>
              <span className="block text-sm font-bold text-slate-900">Require email confirmation (double opt-in)</span>
              <span className="block text-xs text-slate-500 mt-0.5 leading-relaxed">
                New signups get a confirmation email and only join your list, receive the tag and start automations
                after they click the link. Keeps typos and fake addresses out.
              </span>
            </span>
          </label>

          {doubleOptIn && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
              <div>
                <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Customize Confirmation Email
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Customize the confirmation email for this form. Leave blank to use global default settings.
                </p>
              </div>

              <div>
                <label
                  htmlFor="form-opt-in-template"
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1"
                >
                  Pre-created Email Template (Optional)
                </label>
                <select
                  id="form-opt-in-template"
                  value={optInTemplateId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setOptInTemplateId(id);
                    if (id) {
                      const selected = templates.find((t) => t.id === id);
                      if (selected && !optInSubject) {
                        setOptInSubject(selected.subject);
                      }
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent bg-white"
                >
                  <option value="">-- Use Default Confirmation Layout --</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.category || 'marketing'})
                    </option>
                  ))}
                </select>
                {optInTemplateId ? (
                  <p className="text-[11px] text-emerald-700 mt-1">
                    ✓ Using pre-created template design. Confirmation link will be auto-injected if not present.
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-400 mt-1">
                    Select a saved template from your library, or customize the fields below.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="form-opt-in-subject"
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1"
                >
                  Confirmation Email Subject
                </label>
                <input
                  id="form-opt-in-subject"
                  type="text"
                  value={optInSubject}
                  onChange={(e) => setOptInSubject(e.target.value)}
                  placeholder="Please confirm your subscription to {{senderName}}"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent bg-white"
                />
                <p className="text-[10px] text-slate-400 mt-1">Available variables: <code>{'{{senderName}}'}</code>, <code>{'{{firstName}}'}</code></p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="form-opt-in-heading"
                    className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1"
                  >
                    Email Heading
                  </label>
                  <input
                    id="form-opt-in-heading"
                    type="text"
                    value={optInHeading}
                    onChange={(e) => setOptInHeading(e.target.value)}
                    placeholder="Confirm your subscription"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="form-opt-in-button-text"
                    className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1"
                  >
                    Confirmation Button Text
                  </label>
                  <input
                    id="form-opt-in-button-text"
                    type="text"
                    value={optInButtonText}
                    onChange={(e) => setOptInButtonText(e.target.value)}
                    placeholder="Yes, subscribe me"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent bg-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="form-opt-in-message"
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1"
                >
                  Custom Message / Instructions
                </label>
                <textarea
                  id="form-opt-in-message"
                  rows={2}
                  value={optInMessage}
                  onChange={(e) => setOptInMessage(e.target.value)}
                  placeholder="Please confirm that you want to receive emails from {{senderName}}."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent bg-white"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="form-success-message" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Success Message
            </label>
            <input
              id="form-success-message"
              type="text"
              value={successMessage}
              onChange={(e) => setSuccessMessage(e.target.value)}
              placeholder="Thank you for subscribing! Check your inbox."
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent"
            />
          </div>
        </ModalBody>

        {/* Footer buttons */}
        <ModalFooter>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-all disabled:opacity-50 shadow-sm cursor-pointer"
          >
            {saving ? 'Saving...' : form ? 'Update Form' : 'Create Form'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
