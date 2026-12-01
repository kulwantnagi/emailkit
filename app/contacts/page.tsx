'use client';

import React, { useState, useEffect } from 'react';
import { toast } from '@/lib/ui/feedback';
import { Header } from '@/components/Header';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import { formatDate, formatDateShort } from '@/lib/utils';
import {
  Users,
  UserPlus,
  Upload,
  Download,
  Search,
  Filter,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Tag as TagIcon,
  Layers,
  Plus,
  ChevronDown,
  ChevronRight,
  Edit2,
  MoreVertical,
  Check,
  UserCheck,
  UserX,
  Sparkles,
  Star,
  Snowflake,
  RefreshCw,
} from 'lucide-react';
import { TagModal } from '@/components/tags/TagModal';
import { SegmentModal } from '@/components/segments/SegmentModal';
import { BulkTagModal } from '@/components/contacts/BulkTagModal';
import { ContactDetailDrawer } from '@/components/contacts/ContactDetailDrawer';
import { StarRating } from '@/components/contacts/StarRating';
import { ColdPruningModal } from '@/components/contacts/ColdPruningModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ImportWizard } from '@/components/contacts/ImportWizard';
import { FilterSelect } from '@/components/ui/FilterSelect';
import { SubscriberNavTabs } from '@/components/subscribers/SubscriberNavTabs';

interface ContactTagItem {
  tag: {
    id: string;
    name: string;
    color: string;
  };
}

interface Contact {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  status: string;
  engagementScore?: number | null;
  lastEngagedAt?: string | null;
  createdAt: string;
  source?: string | null;
  country?: string | null;
  city?: string | null;
  emailValidation?: string | null;
  tags: ContactTagItem[];
}

interface Facet {
  value: string;
  count: number;
}

const PAGE_SIZE = 50;

const countryName = (code?: string | null) => {
  if (!code) return '';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
};

interface TagItem {
  id: string;
  name: string;
  color: string;
  _count?: { contacts: number };
}

interface SegmentItem {
  id: string;
  name: string;
  description?: string | null;
  filterConfig: any;
  subscriberCount?: number;
  _count?: { broadcasts: number };
}

export default function ContactsPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ total: 0, subscribed: 0, unsubscribed: 0, filteredCount: 0 });

  // Current active view: 'ALL' | { type: 'tag', tag: TagItem } | { type: 'segment', segment: SegmentItem }
  const [activeFilter, setActiveFilter] = useState<
    | { type: 'all' }
    | { type: 'tag'; tag: TagItem }
    | { type: 'segment'; segment: SegmentItem }
  >({ type: 'all' });

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [scoreFilter, setScoreFilter] = useState('ALL');
  const [countryFilter, setCountryFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [validationFilter, setValidationFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [facets, setFacets] = useState<{ countries: Facet[]; sources: Facet[] }>({ countries: [], sources: [] });

  // Sidebar collections
  const [tags, setTags] = useState<TagItem[]>([]);
  const [segments, setSegments] = useState<SegmentItem[]>([]);
  const [sequences, setSequences] = useState<Array<{ id: string; name: string }>>([]);
  const [coldCount, setColdCount] = useState(0);
  const [refreshingScores, setRefreshingScores] = useState(false);
  const [tagSearch, setTagSearch] = useState('');
  const [segmentSearch, setSegmentSearch] = useState('');
  const [tagsExpanded, setTagsExpanded] = useState(true);
  const [segmentsExpanded, setSegmentsExpanded] = useState(true);

  // Selection for bulk actions
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);

  // Modals
  const [showAddContactModal, setShowAddContactModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showTagModal, setShowTagModal] = useState(false);
  const [editingTag, setEditingTag] = useState<TagItem | null>(null);
  const [showSegmentModal, setShowSegmentModal] = useState(false);
  const [editingSegment, setEditingSegment] = useState<SegmentItem | null>(null);
  const [showBulkTagModal, setShowBulkTagModal] = useState(false);
  const [showColdPruningModal, setShowColdPruningModal] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    description: React.ReactNode;
    confirmLabel: string;
    action: () => Promise<void>;
  } | null>(null);
  const [selectedContactForDetail, setSelectedContactForDetail] = useState<string | null>(null);

  // New Contact form
  const [newEmail, setNewEmail] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newStatus, setNewStatus] = useState('SUBSCRIBED');
  const [newSelectedTagIds, setNewSelectedTagIds] = useState<string[]>([]);
  const [isAddingContact, setIsAddingContact] = useState(false);

  useEffect(() => {
    fetchTags();
    fetchSegments();
    fetchColdCount();
    fetchSequences();
    fetchFacets();
  }, []);

  // Any filter change starts again from the first page.
  useEffect(() => {
    setPage(1);
  }, [activeFilter, statusFilter, scoreFilter, countryFilter, sourceFilter, validationFilter]);

  useEffect(() => {
    fetchContacts();
    setSelectedContactIds([]);
  }, [activeFilter, statusFilter, scoreFilter, countryFilter, sourceFilter, validationFilter, page]);

  const fetchFacets = async () => {
    try {
      const res = await fetch('/api/contacts/facets');
      const data = await res.json();
      if (data.success) setFacets({ countries: data.countries, sources: data.sources });
    } catch (err) {
      console.error('Error fetching filter options:', err);
    }
  };

  const fetchColdCount = async () => {
    try {
      const res = await fetch('/api/contacts/cold-pruning');
      const data = await res.json();
      if (data.success) {
        setColdCount(data.totalColdCount);
      }
    } catch (err) {
      console.error('Error fetching cold count:', err);
    }
  };

  const fetchSequences = async () => {
    try {
      const res = await fetch('/api/sequences');
      const data = await res.json();
      if (data.success) {
        setSequences(data.data.map((s: any) => ({ id: s.id, name: s.name })));
      }
    } catch (err) {
      console.error('Error fetching sequences:', err);
    }
  };

  const handleRefreshScores = async () => {
    setRefreshingScores(true);
    try {
      const res = await fetch('/api/contacts/engagement-refresh', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        await fetchContacts();
        await fetchColdCount();
      }
    } catch (err) {
      console.error('Error refreshing engagement scores:', err);
    } finally {
      setRefreshingScores(false);
    }
  };

  const fetchTags = async () => {
    try {
      const res = await fetch('/api/tags');
      const data = await res.json();
      if (data.success) {
        setTags(data.data);
      }
    } catch (err) {
      console.error('Error fetching tags:', err);
    }
  };

  const fetchSegments = async () => {
    try {
      const res = await fetch('/api/segments');
      const data = await res.json();
      if (data.success) {
        setSegments(data.data);
      }
    } catch (err) {
      console.error('Error fetching segments:', err);
    }
  };

  const fetchContacts = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (scoreFilter !== 'ALL') params.set('score', scoreFilter);
      if (countryFilter !== 'ALL') params.set('country', countryFilter);
      if (sourceFilter !== 'ALL') params.set('source', sourceFilter);
      if (validationFilter !== 'ALL') params.set('validation', validationFilter);
      params.set('page', String(page));
      params.set('pageSize', String(PAGE_SIZE));

      if (activeFilter.type === 'tag') {
        params.set('tagId', activeFilter.tag.id);
      } else if (activeFilter.type === 'segment') {
        params.set('segmentId', activeFilter.segment.id);
      }

      const res = await fetch(`/api/contacts?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setContacts(data.data);
        if (data.stats) {
          setStats(data.stats);
        }
        if (data.pagination) setPageCount(data.pagination.pages);
      }
    } catch (err) {
      console.error('Error fetching contacts:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (page !== 1) setPage(1);
    else fetchContacts();
  };

  // Selection handlers
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedContactIds(contacts.map((c) => c.id));
    } else {
      setSelectedContactIds([]);
    }
  };

  const handleSelectOne = (id: string) => {
    if (selectedContactIds.includes(id)) {
      setSelectedContactIds(selectedContactIds.filter((cid) => cid !== id));
    } else {
      setSelectedContactIds([...selectedContactIds, id]);
    }
  };

  // Bulk Delete
  const handleBulkDelete = () => {
    const count = selectedContactIds.length;
    if (count === 0) return;
    const ids = [...selectedContactIds];
    const noun = count === 1 ? 'subscriber' : 'subscribers';

    setPendingDelete({
      title: `Delete ${count} ${noun}?`,
      description: (
        <>
          {count === 1 ? 'This subscriber' : `These ${count} subscribers`} will be permanently removed
          from your list. This cannot be undone.
        </>
      ),
      confirmLabel: `Delete ${count} ${noun}`,
      action: async () => {
        const res = await fetch(`/api/contacts?ids=${ids.join(',')}`, { method: 'DELETE' });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Failed to delete subscribers.');
        fetchContacts();
        fetchTags();
        fetchSegments();
        setSelectedContactIds([]);
      },
    });
  };

  // Single Delete
  const handleDeleteContact = (contact: Contact) => {
    setPendingDelete({
      title: 'Delete subscriber?',
      description: (
        <>
          <span className="font-semibold text-slate-900">{contact.email}</span> will be permanently
          removed from your list. This cannot be undone.
        </>
      ),
      confirmLabel: 'Delete subscriber',
      action: async () => {
        const res = await fetch(`/api/contacts?id=${contact.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Failed to delete subscriber.');
        setSelectedContactIds((prev) => prev.filter((cid) => cid !== contact.id));
        fetchContacts();
        fetchTags();
        fetchSegments();
      },
    });
  };

  // Delete Tag
  const handleDeleteTag = (tag: TagItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setPendingDelete({
      title: 'Delete tag?',
      description: (
        <>
          The tag <span className="font-semibold text-slate-900">{tag.name}</span> will be removed
          from every subscriber that has it. The subscribers themselves are not deleted.
        </>
      ),
      confirmLabel: 'Delete tag',
      action: async () => {
        const res = await fetch(`/api/tags/${tag.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Failed to delete tag.');
        if (activeFilter.type === 'tag' && activeFilter.tag.id === tag.id) {
          setActiveFilter({ type: 'all' });
        }
        fetchTags();
        fetchContacts();
      },
    });
  };

  // Delete Segment
  const handleDeleteSegment = (seg: SegmentItem, e: React.MouseEvent) => {
    e.stopPropagation();
    setPendingDelete({
      title: 'Delete segment?',
      description: (
        <>
          The segment <span className="font-semibold text-slate-900">{seg.name}</span> will be
          deleted. Subscribers in it are not deleted.
        </>
      ),
      confirmLabel: 'Delete segment',
      action: async () => {
        const res = await fetch(`/api/segments/${seg.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Failed to delete segment.');
        if (activeFilter.type === 'segment' && activeFilter.segment.id === seg.id) {
          setActiveFilter({ type: 'all' });
        }
        fetchSegments();
        fetchContacts();
      },
    });
  };

  // Add Contact Form Submit
  const handleAddContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;

    setIsAddingContact(true);
    try {
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newEmail.trim(),
          firstName: newFirstName.trim() || undefined,
          lastName: newLastName.trim() || undefined,
          phone: newPhone.trim() || undefined,
          status: newStatus,
          tagIds: newSelectedTagIds,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setShowAddContactModal(false);
        setNewEmail('');
        setNewFirstName('');
        setNewLastName('');
        setNewPhone('');
        setNewSelectedTagIds([]);
        fetchContacts();
        fetchTags();
        fetchSegments();
      } else {
        toast.error(data.error || 'Failed to add contact');
      }
    } catch {
      toast.error('Error adding contact');
    } finally {
      setIsAddingContact(false);
    }
  };

  // Export CSV: the whole list, built on the server.
  const handleExportCSV = () => {
    window.location.href = '/api/contacts/export';
  };

  // Filtered sidebar lists
  const filteredTags = tags.filter((t) =>
    t.name.toLowerCase().includes(tagSearch.toLowerCase())
  );
  const filteredSegments = segments.filter((s) =>
    s.name.toLowerCase().includes(segmentSearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-50/70">
      <Header title="Subscribers" subtitle="Single-list audience management with Kit-style static Tags and dynamic Segments" />

      <main className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Kit-Style Top Navigation Tabs */}
        <SubscriberNavTabs
          totalSubscribers={stats.total}
          onAddSubscriber={() => setShowAddContactModal(true)}
        />

        {/* Clean Single-Row Action Toolbar */}
        <div className="flex items-center justify-end gap-2.5 flex-wrap sm:flex-nowrap">
            {/* Unified Segmented Data & Taxonomy Tools */}
            <div className="inline-flex items-center bg-white rounded-xl border border-slate-200/90 p-0.5 shadow-2xs divide-x divide-slate-100">
              <button
                onClick={() => setShowImportModal(true)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5"
                title="Import subscribers from CSV"
              >
                <Upload className="w-3.5 h-3.5 text-slate-400" />
                <span>Import</span>
              </button>

              <button
                onClick={handleExportCSV}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5"
                title="Export subscribers as CSV"
              >
                <Download className="w-3.5 h-3.5 text-slate-400" />
                <span>Export</span>
              </button>

              <button
                onClick={() => {
                  setEditingTag(null);
                  setShowTagModal(true);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5"
                title="Create a new tag"
              >
                <TagIcon className="w-3.5 h-3.5 text-slate-400" />
                <span>Tag</span>
              </button>

              <button
                onClick={() => {
                  setEditingSegment(null);
                  setShowSegmentModal(true);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5"
                title="Create a new dynamic segment"
              >
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                <span>Segment</span>
              </button>

              <button
                onClick={() => setShowColdPruningModal(true)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-cyan-700 hover:bg-cyan-50/60 rounded-lg transition-colors flex items-center gap-1.5"
                title="Clean cold/inactive subscribers to protect deliverability"
              >
                <Snowflake className="w-3.5 h-3.5 text-cyan-600" />
                <span>Clean Cold</span>
                {coldCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-cyan-100 text-cyan-800 border border-cyan-200">
                    {coldCount}
                  </span>
                )}
              </button>

              <button
                onClick={handleRefreshScores}
                disabled={refreshingScores}
                className="px-2.5 py-1.5 text-xs font-semibold text-slate-400 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50"
                title="Recalculate 1-5 Star Engagement Scores"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    refreshingScores ? 'animate-spin text-[#8BE600]' : ''
                  }`}
                />
              </button>
            </div>

            {/* Standout Primary Action CTA */}
            <button
              onClick={() => setShowAddContactModal(true)}
              className="px-4 py-2 bg-[#8BE600] hover:bg-[#7cd300] text-[#0B0B0B] text-xs font-bold rounded-xl shadow-xs flex items-center gap-2 transition-all active:scale-95 shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add Subscriber</span>
            </button>
          </div>

        {/* Quick KPI stats row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Subscribers
            </p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 flex items-center gap-1">
              <UserCheck className="w-3.5 h-3.5" /> Active Subscribed
            </p>
            <p className="text-2xl font-bold text-emerald-700 mt-1">{stats.subscribed}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-purple-600 flex items-center gap-1">
              <Layers className="w-3.5 h-3.5" /> Segments
            </p>
            <p className="text-2xl font-bold text-purple-700 mt-1">{segments.length}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 flex items-center gap-1">
              <TagIcon className="w-3.5 h-3.5" /> Tags
            </p>
            <p className="text-2xl font-bold text-indigo-700 mt-1">{tags.length}</p>
          </div>
        </div>

        {/* Main 2-column layout (Table + Kit Sidebar) */}
        <div className="flex flex-col lg:flex-row gap-5 items-start">
          {/* Main Table Column */}
          <div className="flex-1 min-w-0 space-y-4 w-full">
            {/* Active Audience Banner / Context */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {activeFilter.type === 'all' && (
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
                    <span className="text-sm font-bold text-slate-900">
                      All Subscribers
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                      {stats.filteredCount.toLocaleString()} {stats.filteredCount === 1 ? 'subscriber' : 'subscribers'}
                    </span>
                  </div>
                )}

                {activeFilter.type === 'tag' && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: activeFilter.tag.color }}
                    />
                    <span className="text-sm font-bold text-slate-900">
                      Tag: {activeFilter.tag.name}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold border border-indigo-200/60">
                      {stats.filteredCount.toLocaleString()} subscribers
                    </span>
                    <button
                      onClick={() => {
                        setEditingTag(activeFilter.tag);
                        setShowTagModal(true);
                      }}
                      className="text-xs text-slate-500 hover:text-indigo-600 font-medium flex items-center gap-1 ml-1"
                    >
                      <Edit2 className="w-3 h-3" /> Edit Tag
                    </button>
                  </div>
                )}

                {activeFilter.type === 'segment' && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="w-3 h-3 rounded-full bg-purple-600" />
                    <span className="text-sm font-bold text-slate-900">
                      Segment: {activeFilter.segment.name}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 font-bold border border-purple-200/60">
                      {stats.filteredCount.toLocaleString()} subscribers
                    </span>
                    <button
                      onClick={() => {
                        setEditingSegment(activeFilter.segment);
                        setShowSegmentModal(true);
                      }}
                      className="text-xs text-slate-500 hover:text-purple-600 font-medium flex items-center gap-1 ml-1"
                    >
                      <Edit2 className="w-3 h-3" /> Edit Segment
                    </button>
                  </div>
                )}
              </div>

              {activeFilter.type !== 'all' && (
                <button
                  onClick={() => setActiveFilter({ type: 'all' })}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-all flex items-center gap-1 self-start sm:self-auto"
                >
                  <X className="w-3.5 h-3.5" /> Back to All Subscribers
                </button>
              )}
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col gap-2.5">
              <form onSubmit={handleSearchSubmit} className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search by email or name..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 text-slate-800 shadow-xs"
                />
              </form>

              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2">
                  <FilterSelect label="Filter by status" value={statusFilter} onChange={setStatusFilter}>
                    <option value="ALL">All statuses</option>
                    <option value="SUBSCRIBED">Subscribed</option>
                    <option value="UNSUBSCRIBED">Unsubscribed</option>
                    <option value="BOUNCED">Bounced</option>
                    <option value="PENDING">Awaiting confirmation</option>
                  </FilterSelect>

                  <FilterSelect label="Filter by engagement rating" value={scoreFilter} onChange={setScoreFilter}>
                    <option value="ALL">All ratings</option>
                    <option value="5">5 stars</option>
                    <option value="4">4 stars</option>
                    <option value="3">3 stars</option>
                    <option value="2">2 stars</option>
                    <option value="1">1 star (cold)</option>
                  </FilterSelect>

                  <FilterSelect
                    label="Filter by country"
                    value={countryFilter}
                    onChange={setCountryFilter}
                    disabled={facets.countries.length === 0}
                  >
                    <option value="ALL">All countries</option>
                    {facets.countries.map((c) => (
                      <option key={c.value} value={c.value}>
                        {countryName(c.value)} ({c.count.toLocaleString()})
                      </option>
                    ))}
                    <option value="NONE">Unknown</option>
                  </FilterSelect>

                  <FilterSelect
                    label="Filter by source"
                    value={sourceFilter}
                    onChange={setSourceFilter}
                    disabled={facets.sources.length === 0}
                  >
                    <option value="ALL">All sources</option>
                    {facets.sources.map((src) => (
                      <option key={src.value} value={src.value}>
                        {src.value} ({src.count.toLocaleString()})
                      </option>
                    ))}
                  </FilterSelect>

                  <FilterSelect label="Filter by address quality" value={validationFilter} onChange={setValidationFilter}>
                    <option value="ALL">All addresses</option>
                    <option value="VALID">Verified</option>
                    <option value="RISKY">Risky</option>
                    <option value="INVALID">Invalid (never emailed)</option>
                    <option value="UNCHECKED">Not checked</option>
                  </FilterSelect>
                </div>

                {[statusFilter, scoreFilter, countryFilter, sourceFilter, validationFilter].some((v) => v !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('ALL');
                      setScoreFilter('ALL');
                      setCountryFilter('ALL');
                      setSourceFilter('ALL');
                      setValidationFilter('ALL');
                    }}
                    className="self-start inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear filters
                  </button>
                )}
              </div>
            </div>

            {/* Floating Bulk Action Bar */}
            {selectedContactIds.length > 0 && (
              <div className="p-3 bg-slate-900 text-white rounded-xl shadow-lg flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2 duration-150">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-semibold">
                    {selectedContactIds.length} subscriber
                    {selectedContactIds.length > 1 ? 's' : ''} selected
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowBulkTagModal(true)}
                    className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5"
                  >
                    <TagIcon className="w-3.5 h-3.5" />
                    Tag / Untag
                  </button>
                  <button
                    onClick={handleBulkDelete}
                    className="px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                  <button
                    onClick={() => setSelectedContactIds([])}
                    className="text-xs text-slate-400 hover:text-white px-2 py-1"
                  >
                    Deselect
                  </button>
                </div>
              </div>
            )}

            {/* Subscribers Table */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 uppercase tracking-wider font-semibold">
                      <th className="py-2.5 pl-3.5 pr-2 w-8">
                        <input
                          type="checkbox"
                          checked={
                            contacts.length > 0 &&
                            selectedContactIds.length === contacts.length
                          }
                          onChange={(e) => handleSelectAll(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                      </th>
                      <th className="py-2.5 px-3">Subscriber</th>
                      <th className="py-2.5 px-2">Rating</th>
                      <th className="py-2.5 px-2">Status</th>
                      <th className="py-2.5 px-2">Tags</th>
                      <th className="py-2.5 px-2">Location</th>
                      <th className="py-2.5 px-2">Subscribed</th>
                      <th className="py-2.5 pl-2 pr-3.5 text-right w-10">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-400">
                          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
                          Loading subscribers...
                        </td>
                      </tr>
                    ) : contacts.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-slate-500">
                          <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="font-semibold text-slate-700">No subscribers found</p>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {scoreFilter !== 'ALL'
                              ? `No subscribers with ${scoreFilter} star rating.`
                              : activeFilter.type !== 'all'
                              ? 'No subscribers match this tag/segment criteria.'
                              : 'Add your first subscriber or import a CSV list.'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      contacts.map((contact) => {
                        const isSelected = selectedContactIds.includes(contact.id);
                        return (
                          <tr
                            key={contact.id}
                            onClick={() => setSelectedContactForDetail(contact.id)}
                            className={`hover:bg-[#8BE600]/10 cursor-pointer transition-colors group ${
                              isSelected ? 'bg-indigo-50/40' : ''
                            }`}
                          >
                            <td className="py-2.5 pl-3.5 pr-2" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleSelectOne(contact.id)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-700 font-black flex items-center justify-center text-[10px] shrink-0 border border-slate-200 group-hover:bg-[#8BE600] group-hover:text-[#0B0B0B] transition-colors">
                                  {(contact.firstName?.[0] || contact.email[0]).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-bold text-slate-900 group-hover:text-black group-hover:underline truncate max-w-[130px] sm:max-w-[170px] xl:max-w-[220px]">
                                      {contact.firstName || contact.lastName
                                        ? `${contact.firstName || ''} ${contact.lastName || ''}`.trim()
                                        : contact.email}
                                    </p>
                                    <span className="opacity-0 group-hover:opacity-100 text-[10px] font-bold text-slate-400 group-hover:text-[#0B0B0B] transition-opacity shrink-0">
                                      View →
                                    </span>
                                  </div>
                                  {(contact.firstName || contact.lastName) && (
                                    <p className="text-[11px] text-slate-400 truncate max-w-[130px] sm:max-w-[170px] xl:max-w-[220px]">
                                      {contact.email}
                                    </p>
                                  )}
                                  {contact.emailValidation === 'INVALID' && (
                                    <span
                                      title="A validator found this address undeliverable. It is never emailed."
                                      className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-50 text-rose-700 border border-rose-200"
                                    >
                                      Invalid address
                                    </span>
                                  )}
                                  {contact.emailValidation === 'RISKY' && (
                                    <span
                                      title="Unverifiable, disposable or role address (info@, sales@). Still emailed."
                                      className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-50 text-amber-700 border border-amber-200"
                                    >
                                      Risky address
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-1">
                                <StarRating score={contact.engagementScore ?? 3} size="sm" />
                                {contact.engagementScore === 1 && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-cyan-100 text-cyan-800 border border-cyan-200">
                                    Cold
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  contact.status === 'SUBSCRIBED'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                                    : contact.status === 'UNSUBSCRIBED'
                                    ? 'bg-slate-100 text-slate-600'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    contact.status === 'SUBSCRIBED'
                                      ? 'bg-emerald-500'
                                      : contact.status === 'UNSUBSCRIBED'
                                      ? 'bg-slate-400'
                                      : 'bg-rose-500'
                                  }`}
                                />
                                {contact.status}
                              </span>
                            </td>
                            <td className="py-2.5 px-2" onClick={(e) => e.stopPropagation()}>
                              <div className="flex flex-wrap gap-1 max-w-[130px]">
                                {contact.tags.length === 0 ? (
                                  <span className="text-slate-400 italic text-[11px]">No tags</span>
                                ) : (
                                  contact.tags.map(({ tag }) => (
                                    <button
                                      key={tag.id}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveFilter({ type: 'tag', tag });
                                      }}
                                      className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold border flex items-center gap-1 transition-all hover:scale-105 shrink-0"
                                      style={{
                                        backgroundColor: `${tag.color}15`,
                                        borderColor: `${tag.color}30`,
                                        color: tag.color,
                                      }}
                                    >
                                      <span
                                        className="w-1.5 h-1.5 rounded-full"
                                        style={{ backgroundColor: tag.color }}
                                      />
                                      {tag.name}
                                    </button>
                                  ))
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2 text-slate-600 text-[11px] whitespace-nowrap">
                              {contact.country ? (
                                <span title={[contact.city, countryName(contact.country)].filter(Boolean).join(', ')}>
                                  {contact.city ? `${contact.city}, ` : ''}
                                  {contact.country}
                                </span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-slate-500 text-[11px] whitespace-nowrap">
                              <span title={formatDate(contact.createdAt)}>
                                {formatDateShort(contact.createdAt)}
                              </span>
                              {contact.source && (
                                <p className="text-[10px] text-slate-400 truncate max-w-[120px]" title={`Source: ${contact.source}`}>
                                  {contact.source}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 pl-2 pr-3.5 text-right w-10" onClick={(e) => e.stopPropagation()}>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteContact(contact);
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                title="Delete subscriber"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              {pageCount > 1 && (
                <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-xs">
                  <span className="text-slate-500">
                    Showing {((page - 1) * PAGE_SIZE + 1).toLocaleString()}–
                    {Math.min(page * PAGE_SIZE, stats.filteredCount).toLocaleString()} of{' '}
                    {stats.filteredCount.toLocaleString()}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1 || loading}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="px-2 text-slate-500">
                      Page {page} of {pageCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                      disabled={page >= pageCount || loading}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Kit Right Sidebar: Segments & Tags */}
          <div className="w-full lg:w-64 xl:w-72 shrink-0 space-y-4">
            {/* All Subscribers Toggle Card */}
            <button
              onClick={() => setActiveFilter({ type: 'all' })}
              className={`w-full p-3.5 rounded-2xl border text-left transition-all flex items-center justify-between ${
                activeFilter.type === 'all'
                  ? 'bg-[#8BE600] text-[#0B0B0B] border-[#8BE600] shadow-md shadow-[#8BE600]/20 font-bold'
                  : 'bg-white hover:bg-[#F7F7F2] text-[#111111] border-[#E5E5DF] shadow-xs'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Users className={`w-4 h-4 ${activeFilter.type === 'all' ? 'text-[#0B0B0B]' : 'text-[#73736C]'}`} />
                <span className="text-xs font-bold">All Subscribers</span>
              </div>
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                  activeFilter.type === 'all'
                    ? 'bg-black/15 text-[#0B0B0B]'
                    : 'bg-[#F7F7F2] text-[#73736C]'
                }`}
              >
                {stats.total}
              </span>
            </button>

            {/* Segments Section (Kit style) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <button
                  onClick={() => setSegmentsExpanded(!segmentsExpanded)}
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-800 hover:text-purple-600 transition-colors"
                >
                  {segmentsExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                  <Layers className="w-3.5 h-3.5 text-purple-600" />
                  <span>All Segments</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-purple-100 text-purple-700 font-bold">
                    {segments.length}
                  </span>
                </button>

                <button
                  onClick={() => {
                    setEditingSegment(null);
                    setShowSegmentModal(true);
                  }}
                  className="p-1 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
                  title="Create Segment"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {segmentsExpanded && (
                <div className="p-2 space-y-1">
                  {segments.length > 5 && (
                    <div className="p-1 mb-1">
                      <input
                        type="text"
                        placeholder="Filter segments..."
                        value={segmentSearch}
                        onChange={(e) => setSegmentSearch(e.target.value)}
                        className="w-full px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      />
                    </div>
                  )}

                  {filteredSegments.length === 0 ? (
                    <div className="p-4 text-center">
                      <p className="text-xs text-slate-400">No segments created</p>
                      <button
                        onClick={() => {
                          setEditingSegment(null);
                          setShowSegmentModal(true);
                        }}
                        className="text-xs text-purple-600 font-semibold hover:underline mt-1"
                      >
                        + Create a segment
                      </button>
                    </div>
                  ) : (
                    filteredSegments.map((seg) => {
                      const isActive =
                        activeFilter.type === 'segment' && activeFilter.segment.id === seg.id;
                      return (
                        <div
                          key={seg.id}
                          onClick={() => setActiveFilter({ type: 'segment', segment: seg })}
                          className={`group flex items-center justify-between p-2 rounded-xl text-xs cursor-pointer transition-all ${
                            isActive
                              ? 'bg-purple-50 border border-purple-200 text-purple-900 font-bold'
                              : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-purple-500 shrink-0" />
                            <span className="truncate">{seg.name}</span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 ml-2">
                            <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                              {seg.subscriberCount ?? 0}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingSegment(seg);
                                setShowSegmentModal(true);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-purple-600 transition-opacity"
                              title="Edit Segment"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              onClick={(e) => handleDeleteSegment(seg, e)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 transition-opacity"
                              title="Delete Segment"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {/* Tags Section (Kit style) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="p-3.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                <button
                  onClick={() => setTagsExpanded(!tagsExpanded)}
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-800 hover:text-indigo-600 transition-colors"
                >
                  {tagsExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                  <TagIcon className="w-3.5 h-3.5 text-indigo-600" />
                  <span>All Tags</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 font-bold">
                    {tags.length}
                  </span>
                </button>

                <button
                  onClick={() => {
                    setEditingTag(null);
                    setShowTagModal(true);
                  }}
                  className="p-1 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                  title="Create Tag"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {tagsExpanded && (
                <div className="p-2 space-y-1">
                  {tags.length > 5 && (
                    <div className="p-1 mb-1">
                      <input
                        type="text"
                        placeholder="Filter tags..."
                        value={tagSearch}
                        onChange={(e) => setTagSearch(e.target.value)}
                        className="w-full px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                      />
                    </div>
                  )}

                  {filteredTags.length === 0 ? (
                    <div className="p-4 text-center">
                      <p className="text-xs text-slate-400">No tags created</p>
                      <button
                        onClick={() => {
                          setEditingTag(null);
                          setShowTagModal(true);
                        }}
                        className="text-xs text-indigo-600 font-semibold hover:underline mt-1"
                      >
                        + Create a tag
                      </button>
                    </div>
                  ) : (
                    filteredTags.map((tag) => {
                      const isActive =
                        activeFilter.type === 'tag' && activeFilter.tag.id === tag.id;
                      return (
                        <div
                          key={tag.id}
                          onClick={() => setActiveFilter({ type: 'tag', tag })}
                          className={`group flex items-center justify-between p-2 rounded-xl text-xs cursor-pointer transition-all ${
                            isActive
                              ? 'bg-indigo-50 border border-indigo-200 text-indigo-900 font-bold'
                              : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: tag.color }}
                            />
                            <span className="truncate">{tag.name}</span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 ml-2">
                            <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
                              {tag._count?.contacts ?? 0}
                            </span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingTag(tag);
                                setShowTagModal(true);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-indigo-600 transition-opacity"
                              title="Edit Tag"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              onClick={(e) => handleDeleteTag(tag, e)}
                              className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 transition-opacity"
                              title="Delete Tag"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Add Subscriber Modal */}
      <Modal
        open={showAddContactModal}
        onClose={() => setShowAddContactModal(false)}
        title="Add new subscriber"
        icon={<UserPlus />}
        size="md"
        dismissible={!isAddingContact}
      >
        <form onSubmit={handleAddContactSubmit} className="modal-form">
          <ModalBody className="space-y-4">
            <div>
              <label htmlFor="add-contact-email" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Email Address *
              </label>
              <input
                id="add-contact-email"
                type="email"
                required
                placeholder="subscriber@example.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="add-contact-first" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  First Name
                </label>
                <input
                  id="add-contact-first"
                  type="text"
                  placeholder="John"
                  value={newFirstName}
                  onChange={(e) => setNewFirstName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>
              <div>
                <label htmlFor="add-contact-last" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Last Name
                </label>
                <input
                  id="add-contact-last"
                  type="text"
                  placeholder="Doe"
                  value={newLastName}
                  onChange={(e) => setNewLastName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>
            </div>

            <div>
              <label htmlFor="add-contact-status" className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Status
              </label>
              <select
                id="add-contact-status"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              >
                <option value="SUBSCRIBED">Subscribed (Active)</option>
                <option value="UNSUBSCRIBED">Unsubscribed</option>
                <option value="BOUNCED">Bounced</option>
              </select>
            </div>

            <fieldset>
              <legend className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                Attach Tags
              </legend>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 bg-slate-50 rounded-xl border border-slate-200">
                {tags.length === 0 ? (
                  <span className="text-xs text-slate-400 italic">No tags created yet.</span>
                ) : (
                  tags.map((tag) => {
                    const selected = newSelectedTagIds.includes(tag.id);
                    return (
                      <button
                        type="button"
                        key={tag.id}
                        aria-pressed={selected}
                        onClick={() => {
                          if (selected) {
                            setNewSelectedTagIds(newSelectedTagIds.filter((id) => id !== tag.id));
                          } else {
                            setNewSelectedTagIds([...newSelectedTagIds, tag.id]);
                          }
                        }}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-all ${
                          selected
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-600 border border-slate-200'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: selected ? '#fff' : tag.color }}
                        />
                        {tag.name}
                      </button>
                    );
                  })
                )}
              </div>
            </fieldset>
          </ModalBody>

          <ModalFooter>
            <button
              type="button"
              onClick={() => setShowAddContactModal(false)}
              className="px-4 py-2 text-xs text-slate-600 font-medium hover:text-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isAddingContact}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              {isAddingContact && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              Save Subscriber
            </button>
          </ModalFooter>
        </form>
      </Modal>

      {/* CSV Import Wizard */}
      <ImportWizard
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        existingTags={tags}
        onImported={() => {
          fetchContacts();
          fetchTags();
          fetchSegments();
          fetchFacets();
          fetchColdCount();
        }}
      />

      {/* Tag Modal */}
      <TagModal
        isOpen={showTagModal}
        onClose={() => {
          setShowTagModal(false);
          setEditingTag(null);
        }}
        initialTag={editingTag}
        onSaved={() => {
          fetchTags();
          fetchContacts();
        }}
      />

      {/* Segment Modal */}
      <SegmentModal
        isOpen={showSegmentModal}
        onClose={() => {
          setShowSegmentModal(false);
          setEditingSegment(null);
        }}
        initialSegment={editingSegment}
        availableTags={tags}
        onSaved={() => {
          fetchSegments();
          fetchContacts();
        }}
      />

      {/* Bulk Tag Modal */}
      <BulkTagModal
        isOpen={showBulkTagModal}
        onClose={() => setShowBulkTagModal(false)}
        selectedContactIds={selectedContactIds}
        availableTags={tags}
        onSuccess={() => {
          fetchContacts();
          fetchTags();
          fetchSegments();
          setSelectedContactIds([]);
        }}
      />

      {/* Slide-over Subscriber Detail Drawer */}
      <ContactDetailDrawer
        contactId={selectedContactForDetail}
        isOpen={Boolean(selectedContactForDetail)}
        onClose={() => setSelectedContactForDetail(null)}
        onContactUpdated={() => {
          fetchContacts();
          fetchTags();
          fetchSegments();
        }}
        availableTags={tags}
      />

      {/* Cold Subscriber Pruning Modal */}
      <ColdPruningModal
        isOpen={showColdPruningModal}
        onClose={() => setShowColdPruningModal(false)}
        availableSequences={sequences}
        onSuccess={() => {
          fetchContacts();
          fetchColdCount();
          fetchTags();
        }}
      />

      {/* Delete confirmation */}
      <ConfirmDialog
        isOpen={pendingDelete !== null}
        title={pendingDelete?.title ?? ''}
        description={pendingDelete?.description}
        confirmLabel={pendingDelete?.confirmLabel}
        onConfirm={() => pendingDelete?.action()}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
