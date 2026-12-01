'use client';

import React, { useState, useEffect } from 'react';
import { askConfirm, toast } from '@/lib/ui/feedback';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { formatDate } from '@/lib/utils';
import {
  Layers,
  Plus,
  Trash2,
  Users,
  Filter,
  CheckCircle2,
  Loader2,
  Edit2,
  Sparkles,
  ArrowRight,
  Tag as TagIcon,
  Search,
} from 'lucide-react';
import { SegmentModal } from '@/components/segments/SegmentModal';
import { SubscriberNavTabs } from '@/components/subscribers/SubscriberNavTabs';

interface Segment {
  id: string;
  name: string;
  description?: string | null;
  filterConfig: any;
  subscriberCount?: number;
  createdAt: string;
  _count?: { broadcasts: number };
}

export default function SegmentsPage() {
  const [segments, setSegments] = useState<Segment[]>([]);
  const [availableTags, setAvailableTags] = useState<{ id: string; name: string; color: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Segment modal
  const [showSegmentModal, setShowSegmentModal] = useState(false);
  const [editingSegment, setEditingSegment] = useState<Segment | null>(null);

  useEffect(() => {
    fetchSegments();
    fetchTags();
  }, []);

  const fetchSegments = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/segments');
      const data = await res.json();
      if (data.success) setSegments(data.data);
    } catch (err) {
      console.error('Failed to load segments:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTags = async () => {
    try {
      const res = await fetch('/api/tags');
      const data = await res.json();
      if (data.success) setAvailableTags(data.data);
    } catch (err) {
      console.error('Failed to load tags:', err);
    }
  };

  const handleDeleteSegment = async (id: string, name: string) => {
    const ok = await askConfirm({
      title: `Delete the segment "${name}"?`,
      description: 'The subscribers in it aren’t affected.',
      confirmLabel: 'Delete segment',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/segments/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setSegments(segments.filter((s) => s.id !== id));
      } else {
        toast.error(data.error || 'Failed to delete segment');
      }
    } catch {
      toast.error('Error deleting segment');
    }
  };

  const filteredSegments = segments.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      (s.description && s.description.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="min-h-screen bg-slate-50/70">
      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Kit-Style Top Navigation Tabs */}
        <SubscriberNavTabs />

        {/* Top Header & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
              <Layers className="w-5 h-5 text-purple-600" />
              Audience Segments
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fluid, auto-updating saved filters combining multiple tags, dates, and subscriber conditions
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/contacts"
              className="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 shadow-xs flex items-center gap-1.5 transition-all"
            >
              <Users className="w-3.5 h-3.5 text-slate-500" />
              View All Subscribers
            </Link>
            <button
              onClick={() => {
                setEditingSegment(null);
                setShowSegmentModal(true);
              }}
              className="px-4 py-2 bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] text-xs font-bold rounded-xl shadow-xs flex items-center gap-1.5 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Segment
            </button>
          </div>
        </div>

        {/* Search bar */}
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search segments..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 text-slate-800 shadow-xs"
          />
        </div>

        {/* Segments Grid */}
        {loading ? (
          <div className="p-16 text-center text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-purple-600" />
            Loading segments...
          </div>
        ) : filteredSegments.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center mx-auto mb-3">
              <Layers className="w-6 h-6" />
            </div>
            <h3 className="font-semibold text-slate-800 text-base">No segments found</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-4">
              In Kit, Segments are fluid groups based on rules (such as matching multiple tags or excluding buyers). They update automatically!
            </p>
            <button
              onClick={() => {
                setEditingSegment(null);
                setShowSegmentModal(true);
              }}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-semibold shadow-sm inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Segment
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredSegments.map((segment) => {
              return (
                <div
                  key={segment.id}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md transition-all p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                          <Layers className="w-4 h-4" />
                        </div>
                        <h3 className="font-bold text-slate-900 text-sm">{segment.name}</h3>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingSegment(segment);
                            setShowSegmentModal(true);
                          }}
                          className="p-1 rounded-lg text-slate-400 hover:text-purple-600 hover:bg-purple-50 transition-colors"
                          title="Edit Segment"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteSegment(segment.id, segment.name)}
                          className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Delete Segment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {segment.description && (
                      <p className="text-xs text-slate-500 mb-4 line-clamp-2">
                        {segment.description}
                      </p>
                    )}

                    {/* Subscriber Count Badge */}
                    <div className="flex items-center gap-2 p-3 bg-purple-50/60 rounded-xl border border-purple-100 mb-4">
                      <Users className="w-4 h-4 text-purple-600 shrink-0" />
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-lg font-bold text-purple-900">
                          {segment.subscriberCount ?? 0}
                        </span>
                        <span className="text-[11px] font-medium text-purple-700">
                          active subscribers
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-400 text-[11px]">
                      Created {formatDate(segment.createdAt)}
                    </span>
                    <Link
                      href={`/contacts?segmentId=${segment.id}`}
                      className="text-purple-600 hover:text-purple-700 font-semibold flex items-center gap-1 hover:underline"
                    >
                      View Subscribers
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <SegmentModal
        isOpen={showSegmentModal}
        onClose={() => {
          setShowSegmentModal(false);
          setEditingSegment(null);
        }}
        initialSegment={editingSegment}
        availableTags={availableTags}
        onSaved={() => {
          fetchSegments();
        }}
      />
    </div>
  );
}
