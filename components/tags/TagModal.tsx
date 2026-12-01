'use client';

import React, { useState, useEffect } from 'react';
import { Tag as TagIcon, Loader2, Palette } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';

interface TagModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (tag: any) => void;
  initialTag?: { id: string; name: string; color: string } | null;
}

const PRESET_COLORS = [
  { value: '#8BE600', name: 'Lime' },
  { value: '#111111', name: 'Black' },
  { value: '#3b82f6', name: 'Blue' },
  { value: '#06b6d4', name: 'Cyan' },
  { value: '#10b981', name: 'Emerald' },
  { value: '#eab308', name: 'Amber' },
  { value: '#f97316', name: 'Orange' },
  { value: '#ef4444', name: 'Red' },
  { value: '#ec4899', name: 'Pink' },
  { value: '#8b5cf6', name: 'Purple' },
  { value: '#64748b', name: 'Slate' },
];

export function TagModal({ isOpen, onClose, onSaved, initialTag }: TagModalProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#8BE600');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialTag) {
      setName(initialTag.name);
      setColor(initialTag.color || '#8BE600');
    } else {
      setName('');
      setColor('#8BE600');
    }
    setError(null);
  }, [initialTag, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please provide a tag name');
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const url = initialTag ? `/api/tags/${initialTag.id}` : '/api/tags';
      const method = initialTag ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), color }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to save tag');
      }

      onSaved(data.data);
      onClose();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      dismissible={!isSaving}
      title={initialTag ? 'Edit tag' : 'Create new tag'}
      description="A fixed label you attach to subscribers"
      icon={<TagIcon />}
    >
      <form onSubmit={handleSubmit} className="modal-form" noValidate>
        <ModalBody className="space-y-5">
          {error && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="tag-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Tag name
            </label>
            <input
              id="tag-name"
              type="text"
              required
              placeholder="e.g. Webinar Attendee, Purchased Course, VIP"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#4d7f00]/30 focus:border-[#4d7f00] focus:bg-white transition-all text-slate-800"
              autoFocus
            />
          </div>

          <fieldset>
            <legend className="text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              Tag colour
            </legend>
            <div className="flex flex-wrap gap-2 items-center">
              {PRESET_COLORS.map((c) => (
                <button
                  type="button"
                  key={c.value}
                  onClick={() => setColor(c.value)}
                  aria-label={c.name}
                  aria-pressed={color.toLowerCase() === c.value.toLowerCase()}
                  className={`w-7 h-7 rounded-full transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#4d7f00] ${
                    color.toLowerCase() === c.value.toLowerCase() ? 'scale-110 ring-2 ring-offset-2 ring-slate-800' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                aria-label="Custom colour"
                className="w-8 h-8 rounded-full border border-slate-200 cursor-pointer p-0 overflow-hidden"
                title="Custom colour"
              />
            </div>
          </fieldset>
        </ModalBody>

        <ModalFooter>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2.5 bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] rounded-xl text-sm font-bold shadow-xs transition-all flex items-center gap-2 disabled:opacity-50"
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin text-[#0B0B0B]" />}
            {initialTag ? 'Update tag' : 'Save tag'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
