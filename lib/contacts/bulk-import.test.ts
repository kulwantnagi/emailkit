import { describe, it, expect, vi } from 'vitest';
vi.mock('@/lib/db', () => ({ db: {} }));
import { dedupeRecords, mergeImportedContact, type ExistingContact } from './bulk-import';
import type { ImportRecord } from './import-mapping';

const now = new Date('2026-11-28T00:00:00Z');
const rec = (over: Partial<ImportRecord> = {}): ImportRecord => ({
  email: 'a@b.co', firstName: null, lastName: null, phone: null, tags: [], status: 'SUBSCRIBED',
  createdAt: null, lastEngagedAt: null, updatedAt: null, country: null, region: null, city: null,
  timezone: null, source: null, externalId: null, emailValidation: 'UNCHECKED', customFields: {}, ...over,
});
const existing = (over: Partial<ExistingContact> = {}): ExistingContact => ({
  id: 'c1', email: 'a@b.co', firstName: 'Old', lastName: null, phone: '111', status: 'SUBSCRIBED',
  customFields: '{"plan":"pro"}', lastEngagedAt: '2026-10-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z',
  source: 'Form', externalId: null, country: 'IN', region: null, city: null, timezone: null, emailValidation: 'VALID', ...over,
});
const id = () => 'new-id';

describe('mergeImportedContact', () => {
  it('creates a new contact with the old platform’s dates', () => {
    const row = mergeImportedContact(
      rec({ createdAt: '2025-12-30T08:27:00.000Z', updatedAt: '2026-02-05T10:08:00.000Z', lastEngagedAt: '2026-02-05T10:08:00.000Z' }),
      null, null, now, id
    );
    expect(row).toMatchObject({
      id: 'new-id', status: 'SUBSCRIBED', createdAt: '2025-12-30T08:27:00.000Z', updatedAt: '2026-02-05T10:08:00.000Z',
      engagementScore: 1, // last open was over 90 days ago
    });
  });

  it('respects the suppression list for new contacts', () => {
    expect(mergeImportedContact(rec(), null, 'UNSUBSCRIBED', now, id).status).toBe('UNSUBSCRIBED');
    expect(mergeImportedContact(rec(), null, 'COMPLAINT', now, id).status).toBe('BOUNCED');
  });

  it('never re-subscribes an existing contact, but records an opt-out', () => {
    expect(mergeImportedContact(rec(), existing({ status: 'UNSUBSCRIBED' }), null, now, id).status).toBe('UNSUBSCRIBED');
    expect(mergeImportedContact(rec({ status: 'UNSUBSCRIBED' }), existing(), null, now, id).status).toBe('UNSUBSCRIBED');
    expect(mergeImportedContact(rec({ status: 'UNSUBSCRIBED' }), existing({ status: 'BOUNCED' }), null, now, id).status).toBe('BOUNCED');
  });

  it('fills gaps without erasing known values', () => {
    const row = mergeImportedContact(
      rec({ firstName: 'New', city: 'Pune', createdAt: '2025-06-01T00:00:00.000Z', lastEngagedAt: '2026-01-01T00:00:00.000Z', source: 'Encharge import', customFields: { ref: 'x' } }),
      existing(), null, now, id
    );
    expect(row).toMatchObject({
      id: 'c1', firstName: 'New', phone: '111', country: 'IN', city: 'Pune', source: 'Form', emailValidation: 'VALID',
      createdAt: '2025-06-01T00:00:00.000Z', lastEngagedAt: '2026-10-01T00:00:00.000Z',
    });
    expect(JSON.parse(row.customFields)).toEqual({ plan: 'pro', ref: 'x' });
  });
});

describe('dedupeRecords', () => {
  it('merges repeated emails and keeps an opt-out', () => {
    const out = dedupeRecords([
      rec({ tags: ['x'], status: 'UNSUBSCRIBED', city: 'Pune' }),
      rec({ tags: ['y'], firstName: 'Ann' }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ tags: ['x', 'y'], status: 'UNSUBSCRIBED', city: 'Pune', firstName: 'Ann' });
  });
});
