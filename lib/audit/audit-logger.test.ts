import { describe, expect, it, vi } from 'vitest';
import { logAuditEvent } from './audit-logger';

describe('logAuditEvent', () => {
  it('formats structured audit records and streams to console.info', () => {
    const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    const record = logAuditEvent({
      action: 'CONTACTS_EXPORT',
      actorId: 'usr_123',
      actorEmail: 'admin@emailkit.online',
      details: { exportCount: 500 },
      ip: '198.51.100.1',
    });

    expect(record._audit).toBe(true);
    expect(record.action).toBe('CONTACTS_EXPORT');
    expect(record.actorEmail).toBe('admin@emailkit.online');
    expect(record.details.exportCount).toBe(500);
    expect(record.ip).toBe('198.51.100.1');
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('[SECURITY_AUDIT]'));

    consoleSpy.mockRestore();
  });
});
