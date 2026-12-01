import crypto from 'crypto';
import { db } from '@/lib/db';
import { sendEmail } from '@/lib/email/delivery';
import { ROLES, isPrimaryOwner, normalizeRole, type RoleType } from '@/lib/auth/roles';
import { APP_NAME, APP_URL } from '@/lib/config/app';

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: RoleType;
  image?: string | null;
  createdAt: string;
  banned?: boolean | null;
}

export interface TeamInvitationRecord {
  id: string;
  email: string;
  name: string | null;
  role: RoleType;
  token: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  inviterId: string;
  inviterEmail: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
}

/**
 * Fetch all active team members from User table
 */
export async function getTeamMembers(): Promise<TeamMember[]> {
  try {
    const rawUsers = await db.user.findMany({
      orderBy: { createdAt: 'asc' },
    });

    return rawUsers.map((u) => ({
      id: u.id,
      name: u.name || u.email.split('@')[0],
      email: u.email,
      role: normalizeRole(u.role),
      image: u.image,
      createdAt: u.createdAt ? new Date(u.createdAt).toISOString() : new Date().toISOString(),
      banned: u.banned,
    }));
  } catch (error) {
    console.error('Failed to get team members:', error);
    return [];
  }
}

/**
 * Update a team member's role
 */
export async function updateMemberRole(
  userId: string,
  newRole: RoleType,
  _operatorEmail: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const targetUser = await db.user.findUnique({ where: { id: userId } });

    if (!targetUser) {
      return { success: false, error: 'User not found' };
    }

    // Cannot demote primary owner
    if (isPrimaryOwner(targetUser.email) && newRole !== 'super_admin') {
      return { success: false, error: 'Primary owner cannot be demoted from Super Admin' };
    }

    // If demoting from super_admin, verify there is at least one other active super_admin
    if (normalizeRole(targetUser.role) === 'super_admin' && newRole !== 'super_admin') {
      const superAdmins = await db.user.findMany({
        where: { role: 'super_admin', banned: false },
      });
      if (superAdmins.length <= 1) {
        return { success: false, error: 'Cannot demote the only remaining Super Admin.' };
      }
    }

    await db.user.update({
      where: { id: userId },
      data: { role: newRole },
    });

    return { success: true };
  } catch (error: any) {
    console.error('Failed to update member role:', error);
    return { success: false, error: error.message || 'Failed to update member role' };
  }
}

/**
 * Remove a team member
 */
export async function removeTeamMember(
  userId: string,
  operatorEmail: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const targetUser = await db.user.findUnique({ where: { id: userId } });

    if (!targetUser) {
      return { success: false, error: 'User not found' };
    }

    if (targetUser.email === operatorEmail) {
      return { success: false, error: 'You cannot remove your own account.' };
    }

    if (isPrimaryOwner(targetUser.email)) {
      return { success: false, error: 'Primary owner cannot be removed.' };
    }

    await db.user.delete({ where: { id: userId } });

    return { success: true };
  } catch (error: any) {
    console.error('Failed to remove team member:', error);
    return { success: false, error: error.message || 'Failed to remove member' };
  }
}

/**
 * List pending invitations
 */
export async function getPendingInvitations(): Promise<TeamInvitationRecord[]> {
  const invitations = await db.teamInvitation.findMany({
    where: {
      status: 'PENDING',
    },
    orderBy: { createdAt: 'desc' },
  });

  const now = new Date();

  return invitations.map((inv) => {
    const isExpired = new Date(inv.expiresAt) < now;
    return {
      id: inv.id,
      email: inv.email,
      name: inv.name,
      role: normalizeRole(inv.role),
      token: inv.token,
      status: (isExpired ? 'EXPIRED' : inv.status) as any,
      inviterId: inv.inviterId,
      inviterEmail: inv.inviterEmail,
      expiresAt: inv.expiresAt,
      acceptedAt: inv.acceptedAt,
      createdAt: inv.createdAt,
    };
  });
}

/**
 * Generate invitation link from token
 */
export function buildInvitationUrl(token: string): string {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : APP_URL);
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `${cleanBase}/auth/accept-invite?token=${token}`;
}

/**
 * Create a new team invitation and send invite email
 */
export async function createTeamInvitation(data: {
  email: string;
  name?: string;
  role: RoleType;
  inviterId: string;
  inviterEmail: string;
}): Promise<{
  success: boolean;
  invitation?: TeamInvitationRecord;
  inviteUrl?: string;
  emailSent?: boolean;
  error?: string;
}> {
  try {
    const email = data.email.trim().toLowerCase();
    const role = normalizeRole(data.role);

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return { success: false, error: 'Please provide a valid email address.' };
    }

    // Check if user is already a team member in User table
    const existingUser = await db.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return {
        success: false,
        error: `A user with email ${email} already has an active account. You can change their role in Team Members list.`,
      };
    }

    // Check if there is an existing pending invitation for this email; expire/revoke it first
    await db.teamInvitation.updateMany({
      where: {
        email,
        status: 'PENDING',
      },
      data: {
        status: 'REVOKED',
      },
    });

    // Generate secure random token
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    const invitation = await db.teamInvitation.create({
      data: {
        email,
        name: data.name?.trim() || null,
        role,
        token,
        status: 'PENDING',
        inviterId: data.inviterId,
        inviterEmail: data.inviterEmail,
        expiresAt,
      },
    });

    const inviteUrl = buildInvitationUrl(token);
    const roleDef = ROLES[role];

    // Send invitation email
    let emailSent = false;
    try {
      const emailHtml = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>You're invited to ${APP_NAME}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F7F7F2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #111111;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #F7F7F2; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" max-width="560" border="0" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #ffffff; border: 1px solid #E5E5DF; border-radius: 24px; padding: 36px 32px; box-shadow: 0 10px 30px rgba(0,0,0,0.04);">
          <!-- Header -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <div style="display: inline-block; padding: 6px 14px; background-color: #8BE600; color: #0B0B0B; font-weight: 800; font-size: 13px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.05em;">
                ${APP_NAME}
              </div>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom: 12px;">
              <h1 style="margin: 0; font-size: 24px; font-weight: 900; color: #111111; letter-spacing: -0.02em;">
                You've Been Invited to the Team
              </h1>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding-bottom: 28px;">
              <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #525252;">
                <strong>${data.inviterEmail}</strong> has invited you to join <strong>${APP_NAME}</strong> as 
                <span style="display: inline-block; padding: 2px 8px; border-radius: 6px; font-weight: 700; background-color: #f1f5f9; color: #0f172a;">${roleDef.name}</span>.
              </p>
            </td>
          </tr>

          <!-- Role Details Card -->
          <tr>
            <td style="padding-bottom: 30px;">
              <div style="background-color: #FAFAF7; border: 1px solid #EAEAE4; border-radius: 16px; padding: 18px 20px;">
                <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: #73736C;">
                  Your Assigned Access Level
                </p>
                <p style="margin: 0 0 12px 0; font-size: 13px; font-weight: 600; color: #111111;">
                  ${roleDef.shortDesc}
                </p>
                <ul style="margin: 0; padding-left: 18px; font-size: 12px; color: #525252; line-height: 1.7;">
                  ${roleDef.permissions.slice(0, 3).map((p) => `<li>${p}</li>`).join('')}
                </ul>
              </div>
            </td>
          </tr>

          <!-- Action Button -->
          <tr>
            <td align="center" style="padding-bottom: 24px;">
              <a href="${inviteUrl}" target="_blank" style="display: inline-block; background-color: #8BE600; color: #0B0B0B; font-size: 14px; font-weight: 800; text-decoration: none; padding: 14px 32px; border-radius: 14px; box-shadow: 0 4px 12px rgba(139, 230, 0, 0.35);">
                Accept Invitation & Set Up Account &rarr;
              </a>
            </td>
          </tr>

          <!-- Link fallback -->
          <tr>
            <td style="padding-top: 16px; border-top: 1px solid #E5E5DF;">
              <p style="margin: 0 0 6px 0; font-size: 11px; color: #73736C; text-align: center;">
                Button not working? Copy and paste this URL into your browser:
              </p>
              <p style="margin: 0; font-size: 11px; color: #525252; word-break: break-all; text-align: center;">
                <a href="${inviteUrl}" style="color: #4b7800; text-decoration: underline;">${inviteUrl}</a>
              </p>
              <p style="margin: 16px 0 0 0; font-size: 11px; color: #a1a1aa; text-align: center;">
                This invitation link will expire in 7 days. If you were not expecting this, you can safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
      `;

      const sendResult = await sendEmail({
        to: email,
        subject: `You've been invited to join ${APP_NAME} as ${roleDef.name}`,
        html: emailHtml,
        text: `You have been invited by ${data.inviterEmail} to join ${APP_NAME} as ${roleDef.name}.\n\nClick the link below to accept and create your account:\n${inviteUrl}\n\nThis link expires in 7 days.`,
      });

      emailSent = sendResult.ok;
    } catch (mailErr) {
      console.warn('Could not dispatch invitation email automatically (link was generated):', mailErr);
    }

    return {
      success: true,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        name: invitation.name,
        role: normalizeRole(invitation.role),
        token: invitation.token,
        status: invitation.status as any,
        inviterId: invitation.inviterId,
        inviterEmail: invitation.inviterEmail,
        expiresAt: invitation.expiresAt,
        acceptedAt: invitation.acceptedAt,
        createdAt: invitation.createdAt,
      },
      inviteUrl,
      emailSent,
    };
  } catch (error: any) {
    console.error('Failed to create invitation:', error);
    return { success: false, error: error.message || 'Failed to create invitation' };
  }
}

/**
 * Revoke an invitation
 */
export async function revokeInvitation(
  invitationId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await db.teamInvitation.update({
      where: { id: invitationId },
      data: { status: 'REVOKED' },
    });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to revoke invitation' };
  }
}

/**
 * Resend an invitation
 */
export async function resendInvitation(
  invitationId: string,
  _inviterEmail: string
): Promise<{ success: boolean; inviteUrl?: string; error?: string }> {
  try {
    const inv = await db.teamInvitation.findUnique({
      where: { id: invitationId },
    });

    if (!inv) {
      return { success: false, error: 'Invitation not found' };
    }

    const newExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const updated = await db.teamInvitation.update({
      where: { id: invitationId },
      data: {
        expiresAt: newExpiresAt,
        status: 'PENDING',
      },
    });

    const inviteUrl = buildInvitationUrl(updated.token);
    const roleDef = ROLES[normalizeRole(updated.role)];

    try {
      await sendEmail({
        to: updated.email,
        subject: `Reminder: You've been invited to join ${APP_NAME} as ${roleDef.name}`,
        html: `<p>You have a pending invitation to join ${APP_NAME}.</p><p><a href="${inviteUrl}">Click here to accept your invitation</a></p>`,
        text: `You have a pending invitation to join ${APP_NAME} as ${roleDef.name}.\n\nAccept your invitation: ${inviteUrl}`,
      });
    } catch (e) {
      console.warn('Failed to send reminder email:', e);
    }

    return { success: true, inviteUrl };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to resend invitation' };
  }
}

/**
 * Fetch and validate invitation by token
 */
export async function getInvitationByToken(token: string): Promise<{
  valid: boolean;
  invitation?: TeamInvitationRecord;
  error?: string;
}> {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Invalid or missing invitation token.' };
  }

  const invitation = await db.teamInvitation.findUnique({
    where: { token: token.trim() },
  });

  if (!invitation) {
    return { valid: false, error: 'This invitation was not found. Please contact your Super Admin.' };
  }

  if (invitation.status === 'ACCEPTED') {
    return {
      valid: false,
      error: 'This invitation has already been accepted. Please sign in with your credentials.',
    };
  }

  if (invitation.status === 'REVOKED') {
    return {
      valid: false,
      error: 'This invitation has been revoked by the Super Admin.',
    };
  }

  if (new Date(invitation.expiresAt) < new Date()) {
    return {
      valid: false,
      error: 'This invitation link has expired. Please request a new invitation from your Super Admin.',
    };
  }

  return {
    valid: true,
    invitation: {
      id: invitation.id,
      email: invitation.email,
      name: invitation.name,
      role: normalizeRole(invitation.role),
      token: invitation.token,
      status: invitation.status as any,
      inviterId: invitation.inviterId,
      inviterEmail: invitation.inviterEmail,
      expiresAt: invitation.expiresAt,
      acceptedAt: invitation.acceptedAt,
      createdAt: invitation.createdAt,
    },
  };
}
