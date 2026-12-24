export type AuditAction =
  | 'CONTACTS_EXPORT'
  | 'CONTACTS_IMPORT'
  | 'USER_INVITED'
  | 'USER_ROLE_CHANGED'
  | 'USER_REMOVED'
  | 'SETTINGS_UPDATED'
  | 'SENDING_STOP_LIFTED'
  | 'CONTACT_DELETED'
  | 'AUTH_LOGIN_SUCCESS'
  | 'AUTH_LOGIN_FAILURE'
  | 'AUTH_INVITE_ACCEPTED'
  | 'AUTH_OWNER_SETUP'
  | 'AUTH_PASSWORD_RESET'
  | 'AUTH_PASSWORD_RESET_REQUESTED'
  | 'AUTH_RATE_LIMITED';

export interface AuditEvent {
  action: AuditAction;
  actorId: string;
  actorEmail: string;
  target?: string;
  details?: Record<string, any>;
  ip?: string;
  timestamp?: string;
}

export interface SanitizedAuditRecord {
  _audit: true;
  timestamp: string;
  action: AuditAction;
  actorId: string;
  actorEmail: string;
  target?: string;
  details: Record<string, any>;
  ip: string;
}

/**
 * Emits a structured, machine-parsable security audit record for compliance monitoring (SOC 2 CC7.2 / ISO 27001 A.8.15).
 * Output is formatted for ingestion by log collectors and SIEM platforms (Cloudflare Logpush, Datadog, CloudWatch).
 */
export function logAuditEvent(event: AuditEvent): SanitizedAuditRecord {
  const record: SanitizedAuditRecord = {
    _audit: true,
    timestamp: event.timestamp || new Date().toISOString(),
    action: event.action,
    actorId: event.actorId,
    actorEmail: event.actorEmail,
    target: event.target,
    details: event.details || {},
    ip: event.ip || 'unknown',
  };

  console.info(`[SECURITY_AUDIT] ${JSON.stringify(record)}`);
  return record;
}
