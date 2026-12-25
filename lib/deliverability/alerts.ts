import { db } from '@/lib/db';
import { sendEmail } from '@/lib/email/delivery';
import { APP_URL } from '@/lib/config/app';
import { alertPath } from './alert-links';

// Alerts raised by the deliverability checks: one stored row per key, shown on the dashboard and
// emailed to the admins. Callers sit in the send loop and in webhooks, so nothing here may throw.

export type AlertKind =
  | 'campaign_paused'
  | 'sending_stopped'
  | 'blocklist'
  | 'postmaster_spam'
  | 'signup_hold'
  | 'confirmation_rate';

export interface AlertDeps {
  send?: typeof sendEmail;
  now?: Date;
}

const SUBJECT_MAX = 150;

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function emailAdmins(kind: AlertKind, key: string, message: string, send: typeof sendEmail): Promise<boolean> {
  const admins = await db.user.findMany({
    where: { role: { in: ['super_admin', 'admin'] } },
    select: { email: true },
  });
  const link = `${APP_URL}${alertPath(kind, key)}`;
  const html = `<p>${escapeHtml(message)}</p><p><a href="${escapeHtml(link)}">Open EmailKit</a></p>`;
  const subject = `EmailKit: ${message}`.slice(0, SUBJECT_MAX);

  let sent = false;
  for (const admin of admins) {
    try {
      const result = await send({ to: admin.email, subject, html });
      if (result.ok) sent = true;
      else console.error('Alert email was not sent:', result.error);
    } catch (err) {
      console.error('Alert email failed:', err);
    }
  }
  return sent;
}

/**
 * Raises (or refreshes) the alert with this key. Admins are emailed only when this call created
 * the alert or reopened one that was resolved; an alert that is already open just gets its message
 * updated. Never throws.
 */
export async function raiseAlert(kind: AlertKind, key: string, message: string, deps: AlertDeps = {}): Promise<void> {
  try {
    const now = deps.now ?? new Date();

    // Reopen a resolved alert. Only one of several concurrent calls sees count 1.
    let fresh =
      (await db.deliverabilityAlert.updateMany({
        where: { key, resolvedAt: { not: null } },
        data: { kind, message, createdAt: now, resolvedAt: null, emailedAt: null },
      })).count > 0;

    if (!fresh) {
      try {
        await db.deliverabilityAlert.create({ data: { kind, key, message, createdAt: now } });
        fresh = true;
      } catch (err) {
        // Someone else created it first (unique key): it is open, so just refresh the message.
        const existing = await db.deliverabilityAlert.findUnique({ where: { key } });
        if (!existing) throw err;
        await db.deliverabilityAlert.updateMany({ where: { key, resolvedAt: null }, data: { kind, message } });
      }
    }
    if (!fresh) return;

    let sent = false;
    try {
      sent = await emailAdmins(kind, key, message, deps.send ?? sendEmail);
    } catch (err) {
      console.error('Alert email failed:', err);
    }
    if (sent) await db.deliverabilityAlert.updateMany({ where: { key }, data: { emailedAt: now } });
  } catch (err) {
    console.error('Could not raise alert:', key, err);
  }
}

/** Marks the alert with this key as resolved. Never throws. */
export async function resolveAlert(key: string): Promise<void> {
  try {
    await db.deliverabilityAlert.updateMany({ where: { key, resolvedAt: null }, data: { resolvedAt: new Date() } });
  } catch (err) {
    console.error('Could not resolve alert:', key, err);
  }
}

/** Marks every open alert of this kind as resolved, whatever its key. Never throws. */
export async function resolveAlertsOfKind(kind: AlertKind): Promise<void> {
  try {
    await db.deliverabilityAlert.updateMany({ where: { kind, resolvedAt: null }, data: { resolvedAt: new Date() } });
  } catch (err) {
    console.error('Could not resolve alerts:', kind, err);
  }
}
