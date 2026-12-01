'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { askConfirm, toast } from '@/lib/ui/feedback';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { SubscriberNavTabs } from '@/components/subscribers/SubscriberNavTabs';
import { TagModal } from '@/components/tags/TagModal';
import { formatDate } from '@/lib/utils';
import {
  Tag as TagIcon,
  Plus,
  Search,
  Users,
  Edit2,
  Trash2,
  ExternalLink,
  Loader2,
  X,
  AlertCircle,
  Hash,
  Sparkles,
} from 'lucide-react';

interface TagItem {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  _count?: {
    contacts: number;
  };
}

export default function TagsPage() {
  const [tags, setTags] = useState<TagItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Modal states
  const [showTagModal, setShowTagModal] = useState(false);
  const [editingTag, setEditingTag] = useState<TagItem | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchTags = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = search.trim() ? `/api/tags?search=${encodeURIComponent(search.trim())}` : '/api/tags';
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setTags(data.data);
      } else {
        throw new Error(data.error || 'Failed to fetch tags');
      }
    } catch (err: unknown) {
      console.error(err);
      setError(err instanceof Error ? err.message : 'Error fetching tags');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTags();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchTags]);

  const handleDeleteTag = async (tag: TagItem) => {
    const contactCount = tag._count?.contacts ?? 0;
    const ok = await askConfirm({
      title: `Delete the tag "${tag.name}"?`,
      description:
        contactCount > 0
          ? `It's on ${contactCount.toLocaleString()} subscriber${contactCount === 1 ? '' : 's'} and will be removed from them. The subscribers stay.`
          : 'No subscribers have this tag.',
      confirmLabel: 'Delete tag',
    });
    if (!ok) return;

    setDeletingId(tag.id);
    try {
      const res = await fetch(`/api/tags/${tag.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setTags((prev) => prev.filter((t) => t.id !== tag.id));
      } else {
        toast.error(data.error || 'Failed to delete tag');
      }
    } catch (err) {
      console.error(err);
      toast.error('Error deleting tag');
    } finally {
      setDeletingId(null);
    }
  };

  const totalTaggedSubscribers = tags.reduce((acc, t) => acc + (t._count?.contacts ?? 0), 0);
  const topTag = tags.slice().sort((a, b) => (b._count?.contacts ?? 0) - (a._count?.contacts ?? 0))[0];

  return (
    <div className="min-h-screen bg-slate-50/70 pb-20">
      <Header
        title="Tags"
        subtitle="Organize, label, and segment your audience with static tags"
      />

      <main className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Kit-Style Top Navigation Tabs */}
        <SubscriberNavTabs
          onAddSubscriber={() => {
            setEditingTag(null);
            setShowTagModal(true);
          }}
        />

        {/* Top Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Total Tags
              </span>
              <span className="w-8 h-8 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-600">
                <TagIcon className="w-4 h-4" />
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-black text-slate-900">{tags.length}</p>
            <p className="text-xs text-slate-400 mt-1 font-medium">Distinct audience taxonomy labels</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Tagged Contacts
              </span>
              <span className="w-8 h-8 rounded-xl bg-[#8BE600]/20 flex items-center justify-center text-[#1B3600]">
                <Users className="w-4 h-4 text-[#1B3600]" />
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-black text-slate-900">{totalTaggedSubscribers}</p>
            <p className="text-xs text-slate-400 mt-1 font-medium">Total tag-to-subscriber attachments</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                Top Tag
              </span>
              <span className="w-8 h-8 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600">
                <Hash className="w-4 h-4" />
              </span>
            </div>
            <p className="text-xl sm:text-2xl font-black text-slate-900 truncate">
              {topTag ? `#${topTag.name}` : '—'}
            </p>
            <p className="text-xs text-slate-400 mt-1 font-medium">
              {topTag ? `${topTag._count?.contacts ?? 0} active subscribers` : 'No tags assigned yet'}
            </p>
          </div>
        </div>

        {/* Action Toolbar & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200/90 shadow-2xs">
          {/* Live Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tags from database..."
              className="w-full pl-9 pr-9 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#8BE600] focus:bg-white transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Action CTAs */}
          <div className="flex items-center gap-2">
            <Link
              href="/contacts"
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 hover:text-slate-950 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 transition-all flex items-center gap-1.5"
            >
              <Users className="w-3.5 h-3.5 text-slate-500" />
              <span>View Subscribers</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setEditingTag(null);
                setShowTagModal(true);
              }}
              className="px-4 py-2 bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Tag</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Tags Table */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-400 text-xs gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#8BE600]" />
              <span>Loading tags from database...</span>
            </div>
          ) : tags.length === 0 ? (
            <div className="py-20 text-center px-4">
              <TagIcon className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-800">
                {search ? `No tags matching "${search}"` : 'No tags created yet'}
              </h3>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                {search
                  ? 'Try searching with another keyword or create a new tag with this name.'
                  : 'Tags allow you to organize subscribers into interest groups and trigger targeted broadcasts.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingTag(null);
                  setShowTagModal(true);
                }}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#8BE600] text-[#0B0B0B] hover:bg-[#7cd300] transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create New Tag</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/50 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Tag Name</th>
                    <th className="py-3.5 px-4">Color</th>
                    <th className="py-3.5 px-4">Subscribers</th>
                    <th className="py-3.5 px-4">Created Date</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {tags.map((tag) => {
                    const count = tag._count?.contacts ?? 0;
                    return (
                      <tr key={tag.id} className="hover:bg-slate-50/70 transition-colors group">
                        {/* Tag Name with Pill */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-3 h-3 rounded-full shrink-0 shadow-2xs"
                              style={{ backgroundColor: tag.color || '#6366f1' }}
                            />
                            <span className="font-extrabold text-slate-900 group-hover:text-indigo-600 transition-colors">
                              #{tag.name}
                            </span>
                          </div>
                        </td>

                        {/* Color preview */}
                        <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500 uppercase">
                          <span
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold border"
                            style={{
                              backgroundColor: `${tag.color || '#6366f1'}15`,
                              borderColor: `${tag.color || '#6366f1'}30`,
                              color: tag.color || '#6366f1',
                            }}
                          >
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: tag.color || '#6366f1' }}
                            />
                            {tag.color || '#6366f1'}
                          </span>
                        </td>

                        {/* Contacts Count */}
                        <td className="py-3.5 px-4">
                          <Link
                            href={`/contacts?tag=${encodeURIComponent(tag.name)}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                            title={`Filter subscribers by #${tag.name}`}
                          >
                            <Users className="w-3.5 h-3.5 text-slate-500" />
                            <span>{count} {count === 1 ? 'subscriber' : 'subscribers'}</span>
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </Link>
                        </td>

                        {/* Created Date */}
                        <td className="py-3.5 px-4 text-slate-400 font-medium">
                          {formatDate(tag.createdAt)}
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTag(tag);
                                setShowTagModal(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                              title="Edit tag name & color"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteTag(tag)}
                              disabled={deletingId === tag.id}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                              title="Delete tag"
                            >
                              {deletingId === tag.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Create / Edit Tag Modal */}
      <TagModal
        isOpen={showTagModal}
        onClose={() => {
          setShowTagModal(false);
          setEditingTag(null);
        }}
        onSaved={() => {
          fetchTags();
        }}
        initialTag={editingTag}
      />
    </div>
  );
}
