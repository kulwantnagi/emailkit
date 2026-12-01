'use client';

import React, { useState, useEffect } from 'react';
import { toast } from '@/lib/ui/feedback';
import {
  X,
  Mail,
  Calendar,
  Tag as TagIcon,
  Layers,
  Send,
  Eye,
  MousePointerClick,
  AlertCircle,
  CheckCircle2,
  Copy,
  Check,
  Edit2,
  Trash2,
  Plus,
  Zap,
  FormInput,
  Clock,
  UserCheck,
  UserX,
  RefreshCw,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import { formatDate, formatNumber } from '@/lib/utils';
import { StarRating } from '@/components/contacts/StarRating';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';

interface ContactDetailDrawerProps {
  contactId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onContactUpdated?: () => void;
  availableTags?: Array<{ id: string; name: string; color: string }>;
}

export function ContactDetailDrawer({
  contactId,
  isOpen,
  onClose,
  onContactUpdated,
  availableTags = [],
}: ContactDetailDrawerProps) {
  const [loading, setLoading] = useState(true);
  const [contact, setContact] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Inline editing state
  const [isEditing, setIsEditing] = useState(false);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Tag addition state
  const [selectedTagToAdd, setSelectedTagToAdd] = useState('');
  const [tagLoading, setTagLoading] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (isOpen && contactId) {
      fetchContactDetails(contactId);
    } else {
      setContact(null);
      setIsEditing(false);
    }
  }, [isOpen, contactId]);

  const fetchContactDetails = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/contacts/${id}`);
      const json = await res.json();
      if (json.success && json.data) {
        setContact(json.data);
        setEditFirstName(json.data.firstName || '');
        setEditLastName(json.data.lastName || '');
        setEditPhone(json.data.phone || '');
      } else {
        setError(json.error || 'Failed to load subscriber details');
      }
    } catch (err: any) {
      setError(err.message || 'Error fetching subscriber');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyEmail = () => {
    if (!contact?.email) return;
    navigator.clipboard.writeText(contact.email);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveProfile = async () => {
    if (!contact) return;
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: editFirstName,
          lastName: editLastName,
          phone: editPhone,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setContact((prev: any) => ({
          ...prev,
          firstName: editFirstName,
          lastName: editLastName,
          phone: editPhone,
        }));
        setIsEditing(false);
        onContactUpdated?.();
      } else {
        toast.error(json.error || 'Failed to update profile');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error updating profile');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!contact) return;
    const nextStatus = contact.status === 'SUBSCRIBED' ? 'UNSUBSCRIBED' : 'SUBSCRIBED';
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (json.success) {
        setContact((prev: any) => ({ ...prev, status: nextStatus }));
        onContactUpdated?.();
      }
    } catch (err) {
      console.error('Error toggling status:', err);
    }
  };

  const handleAddTag = async () => {
    if (!selectedTagToAdd || !contact) return;
    setTagLoading(true);
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ addTagId: selectedTagToAdd }),
      });
      const json = await res.json();
      if (json.success) {
        fetchContactDetails(contact.id);
        setSelectedTagToAdd('');
        onContactUpdated?.();
      }
    } catch (err) {
      console.error('Error adding tag:', err);
    } finally {
      setTagLoading(false);
    }
  };

  const handleRemoveTag = async (tagId: string) => {
    if (!contact) return;
    setTagLoading(true);
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ removeTagId: tagId }),
      });
      const json = await res.json();
      if (json.success) {
        fetchContactDetails(contact.id);
        onContactUpdated?.();
      }
    } catch (err) {
      console.error('Error removing tag:', err);
    } finally {
      setTagLoading(false);
    }
  };

  const handleDeleteContact = async () => {
    if (!contact) return;
    const res = await fetch(`/api/contacts/${contact.id}`, { method: 'DELETE' });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      throw new Error(json?.error || 'Failed to delete subscriber.');
    }
    onContactUpdated?.();
    onClose();
  };

  const fullName =
    contact && (contact.firstName || contact.lastName)
      ? `${contact.firstName || ''} ${contact.lastName || ''}`.trim()
      : contact?.email || 'Subscriber';

  const initials =
    contact && (contact.firstName?.[0] || contact.email[0]).toUpperCase();

  const assignedTagIds = new Set((contact?.tags || []).map((t: any) => t.tagId || t.tag.id));
  const unassignedTags = availableTags.filter((t) => !assignedTagIds.has(t.id));

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Subscriber profile"
      description={contact?.email}
      size="6xl"
      initialFocus="content"
      headerExtra={
        contact && (
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                contact.status === 'SUBSCRIBED'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border border-slate-200'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  contact.status === 'SUBSCRIBED' ? 'bg-emerald-500' : 'bg-slate-400'
                }`}
              />
              {contact.status}
            </span>

            <button
              type="button"
              onClick={handleToggleStatus}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1 rounded-xl transition-all"
            >
              {contact.status === 'SUBSCRIBED' ? 'Unsubscribe' : 'Resubscribe'}
            </button>
          </div>
        )
      }
    >
      {/* Full Screen Popup Body */}
      {loading ? (
        <ModalBody>
          <div className="flex flex-col items-center justify-center p-12 text-slate-400 text-xs gap-3">
            <RefreshCw className="w-8 h-8 animate-spin text-[#8BE600]" aria-hidden="true" />
            <span className="font-semibold text-slate-600">Loading subscriber profile...</span>
          </div>
        </ModalBody>
      ) : error || !contact ? (
        <ModalBody>
          <div role="alert" className="flex flex-col items-center justify-center p-12 text-center text-rose-600 text-xs">
            <AlertCircle className="w-10 h-10 mx-auto mb-2 text-rose-400" aria-hidden="true" />
            <p className="font-bold text-sm text-rose-700">{error || 'Subscriber could not be loaded'}</p>
          </div>
        </ModalBody>
      ) : (
        <ModalBody>
          {/* 2-Column Responsive Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: Profile & Audience Taxonomy (5 cols) */}
            <div className="lg:col-span-5 space-y-5">
              {/* Identity Card */}
              <div className="bg-[#F7F7F2] rounded-3xl p-6 border border-[#E5E5DF] space-y-4 shadow-2xs">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 rounded-2xl bg-[#0B0B0B] text-[#8BE600] font-black text-xl flex items-center justify-center shadow-xs shrink-0">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-xl font-extrabold text-slate-900 leading-tight truncate">
                        {fullName}
                      </h2>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="text-xs text-slate-600 font-medium truncate">
                          {contact.email}
                        </span>
                        <button
                          onClick={handleCopyEmail}
                          className="text-slate-400 hover:text-slate-700 transition-colors shrink-0"
                          title="Copy email"
                          aria-label={copied ? 'Email copied' : 'Copy email'}
                        >
                          {copied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => setIsEditing(!isEditing)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:text-black bg-white px-2.5 py-1 rounded-xl border border-slate-200 shadow-2xs shrink-0"
                  >
                    <Edit2 className="w-3 h-3" aria-hidden="true" />
                    <span>{isEditing ? 'Cancel' : 'Edit'}</span>
                  </button>
                </div>

                {/* Star Rating Widget */}
                <div className="pt-3 border-t border-[#E5E5DF] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Engagement Score
                    </span>
                    <div className="mt-1">
                      <StarRating score={contact.engagementScore ?? 3} size="md" showLabel />
                    </div>
                  </div>

                  {contact.lastEngagedAt && (
                    <div className="text-right">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Last Engaged
                      </span>
                      <span className="text-xs font-semibold text-slate-700 mt-0.5 block">
                        {formatDate(contact.lastEngagedAt)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Subscribed Date metadata */}
                <div className="pt-3 border-t border-[#E5E5DF] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      Subscribed: <strong className="text-slate-800">{formatDate(contact.createdAt)}</strong>
                    </span>
                  </div>
                  {contact.phone && (
                    <div>
                      <span>
                        Phone: <strong className="text-slate-800">{contact.phone}</strong>
                      </span>
                    </div>
                  )}
                </div>

                {/* Profile: where they came from, where they are, address quality */}
                <ContactProfile contact={contact} />

                {/* Inline Edit Form */}
                {isEditing && (
                  <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-3 animate-in fade-in duration-100">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="contact-edit-first-name" className="text-[10px] font-bold text-slate-400 uppercase">First Name</label>
                        <input
                          id="contact-edit-first-name"
                          type="text"
                          value={editFirstName}
                          onChange={(e) => setEditFirstName(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 mt-1"
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-edit-last-name" className="text-[10px] font-bold text-slate-400 uppercase">Last Name</label>
                        <input
                          id="contact-edit-last-name"
                          type="text"
                          value={editLastName}
                          onChange={(e) => setEditLastName(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 mt-1"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="contact-edit-phone" className="text-[10px] font-bold text-slate-400 uppercase">Phone Number</label>
                      <input
                        id="contact-edit-phone"
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="+1 (555) 000-0000"
                        className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 mt-1"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={handleSaveProfile}
                        className="px-4 py-1.5 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300]"
                      >
                        {savingEdit ? 'Saving...' : 'Save Profile'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Assigned Tags Section */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <TagIcon className="w-3.5 h-3.5 text-indigo-600" />
                    Assigned Tags ({contact.tags.length})
                  </span>

                  {/* Inline Add Tag dropdown */}
                  {unassignedTags.length > 0 && (
                    <div className="flex items-center gap-1">
                      <select
                        aria-label="Add tag"
                        value={selectedTagToAdd}
                        onChange={(e) => setSelectedTagToAdd(e.target.value)}
                        className="px-2.5 py-1 text-xs rounded-xl border border-slate-200 bg-slate-50 text-slate-700"
                      >
                        <option value="">+ Add Tag</option>
                        {unassignedTags.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      {selectedTagToAdd && (
                        <button
                          onClick={handleAddTag}
                          disabled={tagLoading}
                          className="px-3 py-1 text-xs font-bold rounded-xl bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300]"
                        >
                          Add
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 min-h-[48px] p-3 rounded-2xl border border-slate-100 bg-slate-50/60">
                  {contact.tags.length === 0 ? (
                    <span className="text-xs text-slate-400 italic">No tags currently attached</span>
                  ) : (
                    contact.tags.map((t: any) => {
                      const tagObj = t.tag;
                      return (
                        <span
                          key={tagObj.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-800 shadow-2xs"
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: tagObj.color || '#8BE600' }}
                          />
                          <span>{tagObj.name}</span>
                          <button
                            onClick={() => handleRemoveTag(tagObj.id)}
                            className="text-slate-400 hover:text-rose-600 transition-colors ml-0.5"
                            title="Remove Tag"
                            aria-label={`Remove tag ${tagObj.name}`}
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </span>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Evaluated Segments Section */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-2xs space-y-3">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-purple-600" />
                  Active Dynamic Segments ({contact.matchingSegments.length})
                </span>

                <div className="flex flex-wrap gap-1.5 p-3 rounded-2xl border border-slate-100 bg-slate-50/60 min-h-[48px]">
                  {contact.matchingSegments.length === 0 ? (
                    <span className="text-xs text-slate-400 italic">
                      Does not currently match any dynamic segment rules
                    </span>
                  ) : (
                    contact.matchingSegments.map((seg: any) => (
                      <span
                        key={seg.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-semibold bg-white border border-purple-200 text-purple-800 shadow-2xs"
                      >
                        <Layers className="w-3 h-3 text-purple-600" />
                        <span>{seg.name}</span>
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Performance Metrics & Activity Timeline (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              {/* 4 Stats Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Sent
                  </span>
                  <p className="text-2xl font-black text-slate-900 mt-1">
                    {formatNumber(contact.stats.totalSent)}
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Delivered
                  </span>
                  <p className="text-2xl font-black text-emerald-600 mt-1">
                    {formatNumber(contact.stats.totalDelivered)}
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Opened
                  </span>
                  <p className="text-2xl font-black text-purple-600 mt-1">
                    {formatNumber(contact.stats.totalOpened)}
                  </p>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs text-center">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Open Rate
                  </span>
                  <p className="text-2xl font-black text-[#589b00] mt-1">
                    {contact.stats.openRate}%
                  </p>
                </div>
              </div>

              {/* Complete Activity Timeline */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <span className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <Clock className="w-4 h-4 text-slate-600" />
                    Email & Engagement History
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {contact.activities.length} total events
                  </span>
                </div>

                {contact.activities.length === 0 ? (
                  <div className="p-12 text-center text-xs text-slate-400 bg-slate-50 rounded-2xl">
                    No interactions recorded yet.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                    {contact.activities.map((act: any) => {
                      return (
                        <div
                          key={act.id}
                          className="p-3.5 rounded-2xl border border-slate-200/80 bg-white hover:bg-slate-50/70 transition-colors flex items-start gap-3.5"
                        >
                          {/* Event icon */}
                          <div
                            className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${
                              act.type === 'EMAIL_OPENED'
                                ? 'bg-purple-50 text-purple-600'
                                : act.type === 'EMAIL_SENT'
                                ? 'bg-blue-50 text-blue-600'
                                : act.type === 'FORM_SUBMITTED'
                                ? 'bg-emerald-50 text-emerald-600'
                                : act.type === 'WORKFLOW_TRIGGERED'
                                ? 'bg-amber-50 text-amber-600'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {act.type === 'EMAIL_OPENED' ? (
                              <Eye className="w-4 h-4" />
                            ) : act.type === 'EMAIL_SENT' ? (
                              <Send className="w-4 h-4" />
                            ) : act.type === 'FORM_SUBMITTED' ? (
                              <FormInput className="w-4 h-4" />
                            ) : act.type === 'WORKFLOW_TRIGGERED' ? (
                              <Zap className="w-4 h-4" />
                            ) : (
                              <UserCheck className="w-4 h-4" />
                            )}
                          </div>

                          {/* Event content */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {act.title}
                              </p>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {formatDate(act.date)}
                              </span>
                            </div>
                            {act.subject && (
                              <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                Subject: {act.subject}
                              </p>
                            )}
                            {act.status && (
                              <div className="mt-1 flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                    act.status === 'OPENED'
                                      ? 'bg-purple-50 text-purple-700'
                                      : act.status === 'DELIVERED'
                                      ? 'bg-blue-50 text-blue-700'
                                      : act.status === 'FAILED'
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {act.status}
                                </span>
                                {act.error && (
                                  <span className="text-[10px] text-rose-600 truncate">
                                    {act.error}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </ModalBody>
      )}

      {contact && (
        <ModalFooter className="justify-between">
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-100/60 transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <span>Delete subscriber permanently</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 rounded-xl text-xs font-bold bg-[#0B0B0B] text-white hover:bg-slate-800 transition-colors shadow-xs"
          >
            Close
          </button>
        </ModalFooter>
      )}

      <ConfirmDialog
        isOpen={showDeleteConfirm && Boolean(contact)}
        title="Delete subscriber?"
        description={
          <>
            <span className="font-semibold text-slate-900">{contact?.email}</span> will be permanently
            removed from your list. This cannot be undone.
          </>
        }
        confirmLabel="Delete subscriber"
        onConfirm={handleDeleteContact}
        onClose={() => setShowDeleteConfirm(false)}
      />
    </Modal>
  );
}

const QUALITY: Record<string, { label: string; className: string; note: string }> = {
  VALID: { label: 'Verified', className: 'bg-emerald-50 text-emerald-700 border-emerald-200', note: 'Passed email validation.' },
  RISKY: {
    label: 'Risky',
    className: 'bg-amber-50 text-amber-700 border-amber-200',
    note: 'Unverifiable, disposable or a role address (info@, sales@). Still emailed.',
  },
  INVALID: {
    label: 'Invalid',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
    note: 'Failed email validation. Never emailed, to protect your sender reputation.',
  },
};

function localTime(timezone: string): string | null {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(new Date());
  } catch {
    return null;
  }
}

function regionName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

function ContactProfile({ contact }: { contact: any }) {
  const custom = Object.entries((contact.customFields as Record<string, unknown>) || {}).filter(
    ([, v]) => v !== null && v !== undefined && String(v).trim() !== ''
  );
  const location = [contact.city, contact.region, contact.country ? regionName(contact.country) : null].filter(Boolean).join(', ');
  const quality = QUALITY[contact.emailValidation as string];
  const rows: Array<[string, React.ReactNode]> = [];
  if (contact.source) rows.push(['Source', contact.source]);
  if (location) rows.push(['Location', location]);
  if (contact.timezone) {
    const now = localTime(contact.timezone);
    rows.push(['Timezone', now ? `${contact.timezone} · ${now} there now` : contact.timezone]);
  }
  if (quality) {
    rows.push([
      'Address',
      <span key="q" title={quality.note} className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold ${quality.className}`}>
        {quality.label}
      </span>,
    ]);
  }
  if (contact.externalId) rows.push(['Old platform ID', <code key="x" className="text-[10px]">{contact.externalId}</code>]);
  for (const [k, v] of custom) rows.push([k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()), String(v)]);

  if (rows.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1.5 p-3 rounded-2xl border border-[#E5E5DF] bg-white text-xs">
      {rows.map(([label, value]) => (
        <React.Fragment key={label}>
          <dt className="text-slate-400 font-semibold whitespace-nowrap">{label}</dt>
          <dd className="text-slate-800 break-words min-w-0">{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
