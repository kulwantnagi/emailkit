'use client';

import React, { useState } from 'react';
import { Tag as TagIcon, Loader2 } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';

interface BulkTagModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedContactIds: string[];
  availableTags: Array<{ id: string; name: string; color: string }>;
  onSuccess: () => void;
}

export function BulkTagModal({
  isOpen,
  onClose,
  selectedContactIds,
  availableTags,
  onSuccess,
}: BulkTagModalProps) {
  const [selectedTagId, setSelectedTagId] = useState<string>(
    availableTags.length > 0 ? availableTags[0].id : ''
  );
  const [action, setAction] = useState<'add' | 'remove'>('add');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTagId) {
      setError('Please select a tag');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/contacts/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactIds: selectedContactIds,
          tagId: selectedTagId,
          action,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to update tags');
      }

      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      dismissible={!isSubmitting}
      title="Bulk tag subscribers"
      description={`Applying to ${selectedContactIds.length} selected subscriber${selectedContactIds.length > 1 ? 's' : ''}`}
      icon={<TagIcon />}
    >
      <form onSubmit={handleSubmit} className="modal-form">
        <ModalBody className="space-y-4">
          {error && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              {error}
            </div>
          )}

          <fieldset>
            <legend className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
              Action
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAction('add')}
                aria-pressed={action === 'add'}
                className={`py-2 px-3 text-xs font-medium rounded-xl border transition-all ${
                  action === 'add'
                    ? 'bg-[#8BE600]/15 border-[#8BE600] text-[#111111] font-bold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                + Add Tag to selected
              </button>
              <button
                type="button"
                onClick={() => setAction('remove')}
                aria-pressed={action === 'remove'}
                className={`py-2 px-3 text-xs font-medium rounded-xl border transition-all ${
                  action === 'remove'
                    ? 'bg-rose-50 border-rose-500 text-rose-700 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                - Remove Tag from selected
              </button>
            </div>
          </fieldset>

          <div>
            <label htmlFor="bulk-tag-select" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Select Tag
            </label>
            <select
              id="bulk-tag-select"
              value={selectedTagId}
              onChange={(e) => setSelectedTagId(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#8BE600]/30 focus:border-[#8BE600] focus:bg-white text-slate-800"
            >
              {availableTags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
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
            disabled={isSubmitting || !selectedTagId}
            className="px-5 py-2.5 bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] rounded-xl text-sm font-bold shadow-xs transition-all flex items-center gap-2 disabled:opacity-50"
          >
            {isSubmitting && <Loader2 className="w-4 h-4 animate-spin text-[#0B0B0B]" aria-hidden="true" />}
            {action === 'add' ? 'Apply Tag' : 'Remove Tag'}
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
