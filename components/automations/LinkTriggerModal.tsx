'use client';

import React, { useState, useEffect } from 'react';
import { Link2, AlertCircle, CheckCircle2, Tag as TagIcon, Copy } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';

interface LinkTriggerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  trigger?: any | null;
}

export function LinkTriggerModal({
  isOpen,
  onClose,
  onSaved,
  trigger,
}: LinkTriggerModalProps) {
  const [name, setName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [actionType, setActionType] = useState('ADD_TAG');
  const [targetTagId, setTargetTagId] = useState('');
  const [tags, setTags] = useState<any[]>([]);
  const [loadingTags, setLoadingTags] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      fetchTags();
      if (trigger) {
        setName(trigger.name || '');
        setTargetUrl(trigger.targetUrl || '');
        setActionType(trigger.actionType || 'ADD_TAG');
        setTargetTagId(trigger.targetTagId || '');
      } else {
        setName('');
        setTargetUrl('');
        setActionType('ADD_TAG');
        setTargetTagId('');
      }
    }
  }, [isOpen, trigger]);

  const fetchTags = async () => {
    try {
      const res = await fetch('/api/tags');
      const data = await res.json();
      if (data.success && data.data) {
        setTags(data.data);
        if (!trigger && data.data.length > 0 && !targetTagId) {
          setTargetTagId(data.data[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to load tags:', err);
    } finally {
      setLoadingTags(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !targetUrl.trim()) {
      setError('Please provide both name and destination URL');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const url = trigger ? `/api/link-triggers/${trigger.id}` : '/api/link-triggers';
      const method = trigger ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          targetUrl: targetUrl.trim(),
          actionType,
          targetTagId: targetTagId || null,
        }),
      });

      const data = await res.json();
      if (data.success) {
        onSaved();
        onClose();
      } else {
        setError(data.error || 'Failed to save link trigger');
      }
    } catch (err: any) {
      setError(err.message || 'Error saving link trigger');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      dismissible={!saving}
      title={trigger ? 'Edit link trigger' : 'New smart link trigger'}
      description="Automatically tag subscribers when they click this link"
      icon={<Link2 />}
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

          <div>
            <label htmlFor="link-trigger-name" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Trigger name
            </label>
            <input
              id="link-trigger-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Interested in SEO Masterclass"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent"
            />
          </div>

          <div>
            <label htmlFor="link-trigger-url" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Destination URL
            </label>
            <input
              id="link-trigger-url"
              type="text"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://yourwebsite.com/offer"
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="link-trigger-action" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Action
              </label>
              <select
                id="link-trigger-action"
                value={actionType}
                onChange={(e) => setActionType(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent bg-white"
              >
                <option value="ADD_TAG">Add Tag</option>
                <option value="REMOVE_TAG">Remove Tag</option>
              </select>
            </div>

            <div>
              <label htmlFor="link-trigger-tag" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Target tag
              </label>
              <select
                id="link-trigger-tag"
                value={targetTagId}
                onChange={(e) => setTargetTagId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:border-transparent bg-white"
              >
                <option value="">-- Select Tag --</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl text-xs text-slate-600 space-y-1">
            <span className="font-bold text-slate-800">💡 How to use in emails:</span>
            <p>
              When writing an email, link your text/button to{' '}
              <code className="text-slate-900 bg-slate-200/60 px-1 py-0.5 rounded font-mono">
                {`${process.env.NEXT_PUBLIC_APP_URL || 'https://emailkit.online'}/l/${trigger?.id || 'ID'}?c={{email}}`}
              </code>
              . The subscriber will be tagged instantly upon clicking and redirected smoothly!
            </p>
          </div>
        </ModalBody>

        <ModalFooter>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-all disabled:opacity-50 shadow-sm"
          >
            {saving ? 'Saving...' : trigger ? 'Update Trigger' : 'Create Link Trigger'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
