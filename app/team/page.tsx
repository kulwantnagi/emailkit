'use client';

import React, { useState, useEffect } from 'react';
import { askConfirm } from '@/lib/ui/feedback';
import { Header } from '@/components/Header';
import { Modal, ModalBody, ModalFooter } from '@/components/ui/Modal';
import {
  ShieldCheck,
  UserPlus,
  Users,
  Mail,
  User,
  Clock,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Loader2,
  X,
  ExternalLink,
  Shield,
  Send,
  Zap,
  BarChart3,
  Lock,
} from 'lucide-react';
import { ROLES, isPrimaryOwner, type RoleType } from '@/lib/auth/roles';

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: RoleType;
  image?: string | null;
  createdAt: string;
  banned?: boolean | null;
}

interface PendingInvitation {
  id: string;
  email: string;
  name: string | null;
  role: RoleType;
  token: string;
  status: string;
  inviterEmail: string;
  expiresAt: string;
  createdAt: string;
}

interface CurrentUser {
  id: string;
  email: string;
  name?: string | null;
  role: RoleType;
  isSuperAdmin: boolean;
  isAdmin: boolean;
}

export default function TeamManagementPage() {
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<PendingInvitation[]>([]);

  // Invite modal state
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<RoleType>('editor');
  const [isInviting, setIsInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Success modal state
  const [successData, setSuccessData] = useState<{
    email: string;
    roleName: string;
    inviteUrl: string;
    emailSent: boolean;
  } | null>(null);

  // Action feedback
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  useEffect(() => {
    fetchTeamData();
  }, []);

  const fetchTeamData = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/team/members');
      const data = await res.json();
      if (data.success && data.data) {
        setCurrentUser(data.data.currentUser);
        setMembers(data.data.members || []);
        setPendingInvitations(data.data.pendingInvitations || []);
      } else {
        setActionMessage({ type: 'error', text: data.error || 'Failed to load team data' });
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: 'Error connecting to team service.' });
    } finally {
      setLoading(false);
    }
  };

  const handleOpenInvite = () => {
    setInviteEmail('');
    setInviteName('');
    setInviteRole('editor');
    setInviteError(null);
    setIsInviteModalOpen(true);
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) {
      setInviteError('Please enter an email address.');
      return;
    }

    try {
      setIsInviting(true);
      setInviteError(null);

      const res = await fetch('/api/team/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          name: inviteName.trim() || undefined,
          role: inviteRole,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setInviteError(data.error || 'Failed to send invitation.');
        return;
      }

      setIsInviteModalOpen(false);
      setSuccessData({
        email: inviteEmail.trim(),
        roleName: ROLES[inviteRole].name,
        inviteUrl: data.data.inviteUrl,
        emailSent: Boolean(data.data.emailSent),
      });

      fetchTeamData();
    } catch (err: any) {
      setInviteError(err.message || 'Network error while sending invite.');
    } finally {
      setIsInviting(false);
    }
  };

  const handleRoleChange = async (userId: string, newRole: RoleType) => {
    try {
      setUpdatingMemberId(userId);
      const res = await fetch('/api/team/role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role: newRole }),
      });

      const data = await res.json();
      if (data.success) {
        setActionMessage({ type: 'success', text: 'Member access level updated successfully.' });
        fetchTeamData();
      } else {
        setActionMessage({ type: 'error', text: data.error || 'Failed to update member role.' });
      }
    } catch (err: any) {
      setActionMessage({ type: 'error', text: 'Network error updating role.' });
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleRemoveMember = async (userId: string, memberEmail: string) => {
    const ok = await askConfirm({
      title: `Remove ${memberEmail} from the team?`,
      description: 'They lose access to the dashboard.',
      confirmLabel: 'Remove',
    });
    if (!ok) return;

    try {
      setUpdatingMemberId(userId);
      const res = await fetch(`/api/team/members/${userId}`, {
        method: 'DELETE',
      });
      const data = await res.json();

      if (data.success) {
        setActionMessage({ type: 'success', text: `Team member ${memberEmail} was removed.` });
        fetchTeamData();
      } else {
        setActionMessage({ type: 'error', text: data.error || 'Failed to remove member.' });
      }
    } catch {
      setActionMessage({ type: 'error', text: 'Network error removing member.' });
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleResendInvite = async (invitationId: string) => {
    try {
      setResendingId(invitationId);
      const res = await fetch('/api/team/invite/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invitationId }),
      });
      const data = await res.json();

      if (data.success) {
        setActionMessage({ type: 'success', text: 'Invitation refreshed & reminder sent.' });
        fetchTeamData();
      } else {
        setActionMessage({ type: 'error', text: data.error || 'Failed to resend invitation.' });
      }
    } catch {
      setActionMessage({ type: 'error', text: 'Network error resending invitation.' });
    } finally {
      setResendingId(null);
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    const ok = await askConfirm({
      title: 'Revoke this invitation?',
      description: 'The invite link stops working. You can send a new one later.',
      confirmLabel: 'Revoke',
    });
    if (!ok) return;

    try {
      setRevokingId(invitationId);
      const res = await fetch('/api/team/invite/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invitationId }),
      });
      const data = await res.json();

      if (data.success) {
        setActionMessage({ type: 'success', text: 'Invitation has been revoked.' });
        fetchTeamData();
      } else {
        setActionMessage({ type: 'error', text: data.error || 'Failed to revoke invitation.' });
      }
    } catch {
      setActionMessage({ type: 'error', text: 'Network error revoking invitation.' });
    } finally {
      setRevokingId(null);
    }
  };

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedToken(id);
      setTimeout(() => setCopiedToken(null), 2500);
    } catch (e) {
      console.error('Clipboard copy failed:', e);
    }
  };

  const isSuper = currentUser?.isSuperAdmin === true;

  return (
    <div className="min-h-screen bg-[#F7F7F2] pb-16">
      <Header
        title="Team Members"
        subtitle="Manage collaborators, assign role permissions, and invite new members to the platform."
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-6">
        {/* Banner Alert Feedback */}
        {actionMessage && (
          <div
            className={`p-4 rounded-2xl border flex items-center justify-between text-xs font-semibold animate-in fade-in duration-200 ${
              actionMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {actionMessage.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{actionMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionMessage(null)}
              className="text-slate-400 hover:text-slate-600 p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Super Admin Notice if not Super Admin */}
        {!loading && !isSuper && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-800">
            <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">View-Only Team Access: </span>
              Only the <strong>Super Admin</strong> can invite new team members or modify member roles. You can view the current team list below.
            </div>
          </div>
        )}

        {/* Top Control Bar & Stats */}
        <div className="bg-white border border-[#E5E5DF] rounded-3xl p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#8BE600]/15 border border-[#8BE600]/30 flex items-center justify-center text-[#1B3600] shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black text-slate-900 tracking-tight">Team Overview</h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                  {members.length} {members.length === 1 ? 'member' : 'members'}
                </span>
                {pendingInvitations.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                    {pendingInvitations.length} pending
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Role-based access system governing platform abilities and operations.
              </p>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={handleOpenInvite}
              disabled={!isSuper}
              title={isSuper ? 'Invite team member' : 'Only Super Admin can invite team members'}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#8BE600] hover:bg-[#7cd400] disabled:opacity-50 disabled:cursor-not-allowed text-[#0B0B0B] font-bold text-xs shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-98"
            >
              <UserPlus className="w-4 h-4" />
              <span>Invite Team Member</span>
            </button>
          </div>
        </div>

        {/* Team Members List */}
        <div className="bg-white border border-[#E5E5DF] rounded-3xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-[#E5E5DF] flex items-center justify-between bg-[#FDFDFB]">
            <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1B3600]" />
              Active Team Members
            </h3>
            <span className="text-xs font-semibold text-slate-400">
              {members.length} total
            </span>
          </div>

          {loading ? (
            <div className="p-12 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
              <p className="text-xs text-slate-400 font-medium">Loading team members...</p>
            </div>
          ) : members.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500 font-medium">
              No team members found.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E5DF]">
              {members.map((member) => {
                const isCurrent = currentUser?.email === member.email;
                const isOwner = isPrimaryOwner(member.email);
                const roleDef = ROLES[member.role] || ROLES.editor;

                return (
                  <div
                    key={member.id}
                    className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FDFDFB] transition-colors"
                  >
                    {/* User Info */}
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 border border-[#E5E5DF] flex items-center justify-center font-bold text-slate-700 text-xs shrink-0 shadow-2xs">
                        {member.name ? member.name.charAt(0).toUpperCase() : member.email.charAt(0).toUpperCase()}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-900 truncate">
                            {member.name || member.email.split('@')[0]}
                          </span>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#8BE600]/20 text-[#1B3600] border border-[#8BE600]/30">
                              You
                            </span>
                          )}
                          {isOwner && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                              Primary Owner
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-500 font-medium truncate flex items-center gap-2 mt-0.5">
                          <span className="truncate">{member.email}</span>
                          <span>&bull;</span>
                          <span className="text-[11px] text-slate-400">
                            Joined {new Date(member.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Role & Actions */}
                    <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                      {/* Role Selector (or badge if non-super-admin) */}
                      {isSuper && !isOwner ? (
                        <div className="relative">
                          <select
                            value={member.role}
                            disabled={updatingMemberId === member.id}
                            onChange={(e) => handleRoleChange(member.id, e.target.value as RoleType)}
                            className={`text-xs font-bold px-3 py-1.5 rounded-xl border appearance-none pr-8 cursor-pointer transition-all ${roleDef.badgeClass}`}
                          >
                            <option value="super_admin">Super Admin</option>
                            <option value="admin">Admin</option>
                            <option value="editor">Editor / Campaign Manager</option>
                            <option value="viewer">Viewer / Analyst</option>
                          </select>
                          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-slate-500">
                            <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                              <path
                                fillRule="evenodd"
                                d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                                clipRule="evenodd"
                              />
                            </svg>
                          </div>
                        </div>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border ${roleDef.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${roleDef.dotClass}`} />
                          {roleDef.name}
                        </span>
                      )}

                      {/* Remove Member button (Super Admin only, cannot remove self or owner) */}
                      {isSuper && !isCurrent && !isOwner && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(member.id, member.email)}
                          disabled={updatingMemberId === member.id}
                          title="Remove member from team"
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pending Invitations Section */}
        <div className="bg-white border border-[#E5E5DF] rounded-3xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-[#E5E5DF] flex items-center justify-between bg-[#FDFDFB]">
            <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              Pending Invitations
            </h3>
            <span className="text-xs font-semibold text-slate-400">
              {pendingInvitations.length} awaiting response
            </span>
          </div>

          {loading ? (
            <div className="p-8 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            </div>
          ) : pendingInvitations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 font-medium">
              No pending invitations. When you invite team members, they will appear here until they accept.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E5DF]">
              {pendingInvitations.map((inv) => {
                const roleDef = ROLES[inv.role] || ROLES.editor;
                const inviteUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/auth/accept-invite?token=${inv.token}`;
                const isCopied = copiedToken === inv.id;

                return (
                  <div
                    key={inv.id}
                    className="p-5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FDFDFB] transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center font-bold text-xs shrink-0">
                        <Mail className="w-4 h-4" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 truncate">
                            {inv.email}
                          </span>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${roleDef.badgeClass}`}
                          >
                            {roleDef.name}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 font-medium truncate flex items-center gap-2 mt-0.5">
                          <span>Invited by {inv.inviterEmail}</span>
                          <span>&bull;</span>
                          <span className="text-[11px] text-slate-400">
                            Expires {new Date(inv.expiresAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Pending Actions */}
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {/* Copy Link Button */}
                      <button
                        type="button"
                        onClick={() => copyToClipboard(inviteUrl, inv.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E5E5DF] bg-[#F7F7F2] hover:bg-white text-xs font-semibold text-slate-700 transition-all cursor-pointer shadow-2xs"
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700 font-bold">Link Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-slate-500" />
                            <span>Copy Link</span>
                          </>
                        )}
                      </button>

                      {/* Resend Reminder */}
                      {isSuper && (
                        <button
                          type="button"
                          onClick={() => handleResendInvite(inv.id)}
                          disabled={resendingId === inv.id}
                          title="Resend invitation email & renew expiry"
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {resendingId === inv.id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                          ) : (
                            <RefreshCw className="w-4 h-4" />
                          )}
                        </button>
                      )}

                      {/* Revoke Invitation */}
                      {isSuper && (
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv.id)}
                          disabled={revokingId === inv.id}
                          title="Revoke invitation"
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {revokingId === inv.id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-rose-600" />
                          ) : (
                            <X className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Roles & Permissions Breakdown Reference */}
        <div className="bg-white border border-[#E5E5DF] rounded-3xl p-6 sm:p-8 shadow-xs">
          <div className="mb-6">
            <h3 className="text-base font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#1B3600]" />
              Role Access & Permissions Reference
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Understand what each team member level can see and do within {process.env.NEXT_PUBLIC_APP_NAME || 'EmailKit'}.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {(Object.keys(ROLES) as RoleType[]).map((key) => {
              const r = ROLES[key];
              return (
                <div
                  key={key}
                  className="p-5 rounded-2xl border border-[#E5E5DF] bg-[#FDFDFB] flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${r.badgeClass}`}>
                        {r.name}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-700 mb-3 leading-snug">
                      {r.shortDesc}
                    </p>
                    <ul className="space-y-1.5 text-[11px] text-slate-500 font-medium">
                      {r.permissions.map((p, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <Check className="w-3.5 h-3.5 text-[#1B3600] shrink-0 mt-0.5" />
                          <span>{p}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Invite Member Modal */}
      <Modal
        open={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
        title="Invite team member"
        description="Send an email invitation with an assigned role and permission level."
        icon={<UserPlus />}
        size="lg"
        dismissible={!isInviting}
      >
        <form onSubmit={handleSendInvite} className="modal-form">
          <ModalBody className="space-y-5">
            {/* Error Message */}
            {inviteError && (
              <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" aria-hidden="true" />
                <span className="font-medium">{inviteError}</span>
              </div>
            )}

            {/* Email Address */}
            <div>
              <label htmlFor="invite-email" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Work Email Address <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
                <input
                  id="invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#E5E5DF] bg-[#FDFDFB] text-slate-900 placeholder:text-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#8BE600] transition-all"
                />
              </div>
            </div>

            {/* Full Name */}
            <div>
              <label htmlFor="invite-name" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Full Name (Optional)
              </label>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
                <input
                  id="invite-name"
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Sarah Miller"
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-[#E5E5DF] bg-[#FDFDFB] text-slate-900 placeholder:text-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-[#8BE600] transition-all"
                />
              </div>
            </div>

            {/* Role Selection */}
            <fieldset>
              <legend className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                Select Access Privilege <span className="text-rose-500">*</span>
              </legend>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(Object.keys(ROLES) as RoleType[]).map((key) => {
                  const r = ROLES[key];
                  const isSelected = inviteRole === key;

                  return (
                    <button
                      type="button"
                      key={key}
                      onClick={() => setInviteRole(key)}
                      aria-pressed={isSelected}
                      className={`text-left p-3.5 rounded-2xl border cursor-pointer transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4d7f00] ${
                        isSelected
                          ? 'border-[#8BE600] bg-[#8BE600]/10 shadow-xs ring-1 ring-[#8BE600]'
                          : 'border-[#E5E5DF] bg-[#FDFDFB] hover:bg-white hover:border-slate-300'
                      }`}
                    >
                      <span className="flex items-center justify-between mb-1.5">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${r.badgeClass}`}>
                          {r.name}
                        </span>
                        {isSelected && <Check className="w-4 h-4 text-[#1B3600]" aria-hidden="true" />}
                      </span>
                      <span className="block text-[11px] text-slate-600 font-medium leading-relaxed">
                        {r.shortDesc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Selected Role Permissions Preview */}
            <div className="p-3.5 rounded-2xl bg-[#F7F7F2] border border-[#E5E5DF]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Included Permissions for {ROLES[inviteRole].name}:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-slate-600">
                {ROLES[inviteRole].permissions.map((perm, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#8BE600]" aria-hidden="true" />
                    <span className="truncate">{perm}</span>
                  </div>
                ))}
              </div>
            </div>
          </ModalBody>

          {/* Submit Buttons */}
          <ModalFooter>
            <button
              type="button"
              onClick={() => setIsInviteModalOpen(false)}
              className="px-4 py-2.5 rounded-2xl border border-[#E5E5DF] text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isInviting}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#8BE600] hover:bg-[#7cd400] text-[#0B0B0B] font-bold text-xs shadow-xs hover:shadow-md transition-all cursor-pointer disabled:opacity-60"
            >
              {isInviting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#0B0B0B]" aria-hidden="true" />
                  <span>Creating & Dispatching...</span>
                </>
              ) : (
                <>
                  <span>Send Team Invitation</span>
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          </ModalFooter>
        </form>
      </Modal>

      {/* Success Modal with Invite Link */}
      <Modal
        open={!!successData}
        onClose={() => setSuccessData(null)}
        title="Invitation dispatched!"
        icon={<CheckCircle2 />}
        size="lg"
      >
        {successData && (
          <>
            <ModalBody>
              <p className="text-xs text-slate-600 mb-5 leading-relaxed">
                We generated an invitation for <strong>{successData.email}</strong> as{' '}
                <span className="font-bold text-slate-900">{successData.roleName}</span>.
                {successData.emailSent ? (
                  <span className="text-emerald-700 block mt-1 font-semibold">
                    &check; An invitation email was sent to their inbox via your configured email provider.
                  </span>
                ) : (
                  <span className="text-slate-500 block mt-1">
                    You can also directly share the unique invitation link below with them:
                  </span>
                )}
              </p>

              {/* Direct Link Box */}
              <div className="p-3.5 rounded-2xl bg-[#F7F7F2] border border-[#E5E5DF] text-left">
                <label htmlFor="invite-url" className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Invitation Access URL (Valid for 7 days)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="invite-url"
                    type="text"
                    readOnly
                    value={successData.inviteUrl}
                    className="w-full bg-white border border-[#E5E5DF] rounded-xl px-3 py-2 text-xs text-slate-800 font-mono select-all focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => copyToClipboard(successData.inviteUrl, 'modal')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0 transition-all cursor-pointer"
                  >
                    {copiedToken === 'modal' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </ModalBody>

            <ModalFooter>
              <button
                type="button"
                onClick={() => setSuccessData(null)}
                className="px-6 py-2.5 rounded-2xl bg-[#8BE600] hover:bg-[#7cd400] text-[#0B0B0B] font-bold text-xs shadow-xs transition-all cursor-pointer"
              >
                Done
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
