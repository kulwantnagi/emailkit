export type RoleType = 'super_admin' | 'admin' | 'editor' | 'viewer';

export interface RoleDefinition {
  id: RoleType;
  name: string;
  badge: string;
  badgeClass: string;
  dotClass: string;
  shortDesc: string;
  description: string;
  permissions: string[];
}

export const ROLES: Record<RoleType, RoleDefinition> = {
  super_admin: {
    id: 'super_admin',
    name: 'Super Admin',
    badge: 'Super Admin',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    dotClass: 'bg-purple-500',
    shortDesc: 'Full platform control, team management & settings',
    description: 'Unrestricted access to manage team members, invite users, update SMTP settings, and all marketing operations.',
    permissions: [
      'Invite, edit & revoke team members',
      'Manage SMTP and system delivery settings',
      'Create, edit, send & delete broadcast campaigns',
      'Create & manage sequences and automations',
      'Full subscriber & segment management',
      'View system logs and advanced analytics',
    ],
  },
  admin: {
    id: 'admin',
    name: 'Admin',
    badge: 'Admin',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    dotClass: 'bg-blue-500',
    shortDesc: 'Full marketing & campaign operations',
    description: 'Access to all email marketing features, automations, templates, and analytics. Cannot manage team members or edit master credentials.',
    permissions: [
      'Create, edit, send & delete broadcast campaigns',
      'Create & manage sequences and automations',
      'Full subscriber, tags & segment management',
      'Create & edit forms and email templates',
      'View performance analytics and reports',
      'View team members (read-only)',
    ],
  },
  editor: {
    id: 'editor',
    name: 'Editor / Campaign Manager',
    badge: 'Editor',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
    shortDesc: 'Create & edit campaigns, sequences, and templates',
    description: 'Can draft campaigns, edit email templates, configure sequences, and view contacts. Cannot access team management or SMTP credentials.',
    permissions: [
      'Create and edit campaign drafts',
      'Create and edit email templates',
      'Manage sequence emails and autoresponders',
      'View subscribers and audience segments',
      'View campaign analytics & open/click rates',
    ],
  },
  viewer: {
    id: 'viewer',
    name: 'Viewer / Analyst',
    badge: 'Viewer',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
    dotClass: 'bg-slate-500',
    shortDesc: 'Read-only access to campaigns and analytics',
    description: 'Can inspect campaigns, templates, subscriber metrics, and performance analytics. Cannot send or modify data.',
    permissions: [
      'View sent campaigns and previews',
      'View subscriber list and growth charts',
      'Inspect performance reports and engagement',
      'View sequence and automation maps',
    ],
  },
};

export function normalizeRole(role?: string | null): RoleType {
  if (!role) return 'editor';
  const lower = role.toLowerCase().trim();
  if (lower === 'super_admin' || lower === 'superadmin' || lower === 'owner') return 'super_admin';
  if (lower === 'admin') return 'admin';
  if (lower === 'editor' || lower === 'author' || lower === 'manager') return 'editor';
  if (lower === 'viewer' || lower === 'analyst' || lower === 'readonly') return 'viewer';
  return 'editor';
}

// The primary owner can never be demoted or removed. Their super_admin access
// comes from their database role like everyone else's.
export const PRIMARY_OWNER_EMAIL = (
  process.env.NEXT_PUBLIC_PRIMARY_OWNER_EMAIL ||
  process.env.PRIMARY_OWNER_EMAIL ||
  ''
)
  .split(',')[0]
  .trim()
  .toLowerCase();

export function isPrimaryOwner(email: string | null | undefined): boolean {
  const value = (email || '').trim().toLowerCase();
  if (!value) return false;
  const configured = (process.env.NEXT_PUBLIC_PRIMARY_OWNER_EMAIL || process.env.PRIMARY_OWNER_EMAIL || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return configured.includes(value);
}

const RANK: Record<RoleType, number> = { viewer: 0, editor: 1, admin: 2, super_admin: 3 };

/** What an API route requires of its caller. Each capability maps to the lowest role allowed. */
export type Capability =
  | 'read'
  | 'content:write'
  | 'audience:write'
  | 'campaigns:send'
  | 'automations:write'
  | 'settings:manage'
  | 'team:view'
  | 'team:manage';

const MIN_ROLE: Record<Capability, RoleType> = {
  read: 'viewer',
  'content:write': 'editor',
  'audience:write': 'admin',
  'campaigns:send': 'admin',
  'automations:write': 'admin',
  'settings:manage': 'super_admin',
  'team:view': 'admin',
  'team:manage': 'super_admin',
};

export function can(role: string | null | undefined, capability: Capability): boolean {
  return RANK[normalizeRole(role)] >= RANK[MIN_ROLE[capability]];
}

export function isSuperAdmin(role?: string | null): boolean {
  return can(role, 'team:manage');
}

export function isAdmin(role?: string | null): boolean {
  return RANK[normalizeRole(role)] >= RANK.admin;
}
