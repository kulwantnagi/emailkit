import { describe, it, expect } from 'vitest';
import {
  ROLES,
  normalizeRole,
  isSuperAdmin,
  isAdmin,
  can,
  type Capability,
  type RoleType,
} from '@/lib/auth/roles';
import { buildInvitationUrl } from '@/lib/team';

describe('Team Roles & Permission Matrix', () => {
  it('normalizes roles accurately', () => {
    expect(normalizeRole('super_admin')).toBe('super_admin');
    expect(normalizeRole('SUPER_ADMIN')).toBe('super_admin');
    expect(normalizeRole('owner')).toBe('super_admin');
    expect(normalizeRole('admin')).toBe('admin');
    expect(normalizeRole('ADMIN')).toBe('admin');
    expect(normalizeRole('editor')).toBe('editor');
    expect(normalizeRole('manager')).toBe('editor');
    expect(normalizeRole('viewer')).toBe('viewer');
    expect(normalizeRole('analyst')).toBe('viewer');
    expect(normalizeRole(null)).toBe('editor');
    expect(normalizeRole(undefined)).toBe('editor');
  });

  it('takes super admin only from the role, never from the email', () => {
    expect(isSuperAdmin('super_admin')).toBe(true);
    expect(isSuperAdmin('admin')).toBe(false);
    expect(isSuperAdmin('editor')).toBe(false);
    expect(isAdmin('admin')).toBe(true);
    expect(isAdmin('editor')).toBe(false);
  });

  it('maps each capability to its lowest allowed role', () => {
    const matrix: Record<Capability, RoleType[]> = {
      read: ['viewer', 'editor', 'admin', 'super_admin'],
      'content:write': ['editor', 'admin', 'super_admin'],
      'audience:write': ['admin', 'super_admin'],
      'campaigns:send': ['admin', 'super_admin'],
      'automations:write': ['admin', 'super_admin'],
      'settings:manage': ['super_admin'],
      'team:view': ['admin', 'super_admin'],
      'team:manage': ['super_admin'],
    };
    const roles: RoleType[] = ['viewer', 'editor', 'admin', 'super_admin'];
    for (const [capability, allowed] of Object.entries(matrix) as [Capability, RoleType[]][]) {
      for (const role of roles) {
        expect(can(role, capability), `${role} → ${capability}`).toBe(allowed.includes(role));
      }
    }
  });

  it('builds full invitation URLs with tokens', () => {
    const url = buildInvitationUrl('abc123token');
    expect(url).toContain('/auth/accept-invite?token=abc123token');
  });

  it('contains expected permission descriptors for all 4 roles', () => {
    expect(ROLES.super_admin.permissions.length).toBeGreaterThan(0);
    expect(ROLES.admin.permissions.length).toBeGreaterThan(0);
    expect(ROLES.editor.permissions.length).toBeGreaterThan(0);
    expect(ROLES.viewer.permissions.length).toBeGreaterThan(0);
  });
});
