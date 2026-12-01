import { describe, it, expect } from 'vitest';
import {
  autoMap,
  cleanName,
  cleanPhone,
  detectProvider,
  mapRow,
  parseImportDate,
  parseStatus,
  sanitizeRecord,
  summarise,
  tagColorFor,
} from './import-mapping';

const ENCHARGE_HEADERS = [
  'Email', 'First Name', 'Last Name', 'Full Name', 'Last Activity', 'Created At', 'Added to Encharge', 'Lead Score',
  'Updated At', 'Id', 'Phone', 'IP', 'Browser', 'Email Validation Result', 'Email Validation Confidence',
  'Disposable Email', 'Role Email', 'Tags', 'Marketing Emails', 'Country', 'City', 'Region', 'Timezone',
  'Origin Source', 'Origin Source Label', 'Unsubscribed', 'Unsubscribe Reason',
];

describe('column mapping', () => {
  it('recognises an Encharge export and maps every column', () => {
    expect(detectProvider(ENCHARGE_HEADERS).id).toBe('encharge');
    const map = Object.fromEntries(autoMap(ENCHARGE_HEADERS).map((m) => [m.header, m.field]));
    expect(map).toMatchObject({
      Email: 'email', 'First Name': 'firstName', 'Last Name': 'lastName', 'Full Name': 'fullName',
      'Last Activity': 'lastActivityAt', 'Created At': 'createdAt', 'Added to Encharge': 'skip', 'Lead Score': 'skip',
      'Updated At': 'updatedAt', Id: 'externalId', Phone: 'phone', IP: 'skip', Browser: 'skip',
      'Email Validation Result': 'validation', 'Email Validation Confidence': 'validationConfidence',
      'Disposable Email': 'disposable', 'Role Email': 'roleEmail', Tags: 'tags', 'Marketing Emails': 'status',
      Country: 'country', City: 'city', Region: 'region', Timezone: 'timezone', 'Origin Source': 'skip',
      'Origin Source Label': 'source', Unsubscribed: 'unsubscribed', 'Unsubscribe Reason': 'unsubscribeReason',
    });
  });

  it('keeps unknown columns as custom fields and never maps a field twice', () => {
    const map = autoMap(['E-mail', 'Email Address', 'Favourite Colour']);
    expect(map[0].field).toBe('email');
    expect(map[1].field).toBe('skip');
    expect(map[2]).toEqual({ header: 'Favourite Colour', field: 'custom', customKey: 'favouriteColour' });
  });
});

describe('names', () => {
  it('drops a last name that repeats the first name', () => {
    expect(cleanName('Pradnya', 'Pradnya')).toEqual({ firstName: 'Pradnya', lastName: null });
  });
  it('removes a surname appended to the first name', () => {
    expect(cleanName('Sanjay Pandey', 'Pandey')).toEqual({ firstName: 'Sanjay', lastName: 'Pandey' });
  });
  it('title-cases all-lowercase names but leaves mixed case alone', () => {
    expect(cleanName('prakash', 'singh')).toEqual({ firstName: 'Prakash', lastName: 'Singh' });
    expect(cleanName('McKenzie', 'DeSouza')).toEqual({ firstName: 'McKenzie', lastName: 'DeSouza' });
  });
  it('splits the full name only when first and last are empty', () => {
    expect(cleanName('', '', 'Deep Parihar')).toEqual({ firstName: 'Deep', lastName: 'Parihar' });
  });
  it('ignores an email typed into a name field', () => {
    expect(cleanName('someone@x.com', '')).toEqual({ firstName: null, lastName: null });
  });
});

describe('values', () => {
  it('reads Encharge dates as local time', () => {
    const d = parseImportDate('12/30/2025, 1:57 PM', new Date(2026, 10, 28))!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2025, 11, 30, 13, 57]);
    expect(parseImportDate('2/5/2026, 12:05 AM', new Date(2026, 10, 28))!.getHours()).toBe(0);
  });
  it('reads day-first dates when the first number cannot be a month', () => {
    const d = parseImportDate('25/03/2025', new Date(2026, 0, 1))!;
    expect([d.getMonth(), d.getDate()]).toEqual([2, 25]);
  });
  it('rejects impossible and future dates', () => {
    expect(parseImportDate('2/31/2025')).toBeNull();
    expect(parseImportDate('1/1/2099')).toBeNull();
    expect(parseImportDate('not a date')).toBeNull();
  });
  it('normalises phone numbers without guessing a country code', () => {
    expect(cleanPhone('+91 99996-04414')).toBe('+919999604414');
    expect(cleanPhone('8860089114')).toBe('8860089114');
    expect(cleanPhone('123')).toBeNull();
  });
  it('understands opt-out wording from several platforms', () => {
    expect(parseStatus('Opted out')).toBe('UNSUBSCRIBED');
    expect(parseStatus('Opted in')).toBe('SUBSCRIBED');
    expect(parseStatus('cleaned')).toBe('BOUNCED');
    expect(parseStatus('')).toBeNull();
  });
  it('colours tags by purpose', () => {
    expect(tagColorFor('chatgpt-images-masterclass-buyer')).toBe('#16A34A');
    expect(tagColorFor('ai-images-webinar-3feb')).toBe('#2563EB');
    expect(tagColorFor('500-professional-prompts-library')).toBe('#D97706');
    expect(tagColorFor('webinar-recording-access')).toBe('#0891B2');
  });
});

describe('mapRow', () => {
  const mapping = autoMap(ENCHARGE_HEADERS);
  const row = (over: Record<string, string>) => ({ ...Object.fromEntries(ENCHARGE_HEADERS.map((h) => [h, ''])), ...over });
  const now = new Date(2026, 10, 28);

  it('maps a full Encharge row', () => {
    const r = mapRow(
      row({
        Email: ' Suryanshubakshi@gmail.com ', 'First Name': 'Suryanshu', 'Last Name': 'Suryanshu',
        'Created At': '9/5/2025, 10:13 PM', 'Last Activity': '9/10/2025, 8:13 AM', Id: '301f489e',
        Phone: '9540705478', 'Email Validation Result': 'valid', 'Email Validation Confidence': '100',
        'Disposable Email': 'false', 'Role Email': 'false', Tags: 'chatgpt-images-webinar-7sept,webinar-attendees-everyone',
        Country: 'IN', City: 'New Delhi', Region: 'DL', Timezone: 'Asia/Kolkata',
      }),
      mapping,
      { defaultSource: 'Encharge import', now }
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record).toMatchObject({
      email: 'suryanshubakshi@gmail.com', firstName: 'Suryanshu', lastName: null, phone: '9540705478',
      tags: ['chatgpt-images-webinar-7sept', 'webinar-attendees-everyone'], status: 'SUBSCRIBED',
      country: 'IN', city: 'New Delhi', region: 'DL', timezone: 'Asia/Kolkata', source: 'Encharge import',
      externalId: '301f489e', emailValidation: 'VALID', customFields: {},
    });
    expect(new Date(r.record.createdAt!).getDate()).toBe(5);
  });

  it('marks opt-outs unsubscribed and keeps the reason', () => {
    const r = mapRow(row({ Email: 'a@b.co', 'Marketing Emails': 'Opted out' }), mapping, { now });
    expect(r.ok && r.record.status).toBe('UNSUBSCRIBED');
    const u = mapRow(row({ Email: 'a@b.co', Unsubscribed: 'true', 'Unsubscribe Reason': 'Too many emails' }), mapping, { now });
    expect(u.ok && u.record).toMatchObject({ status: 'UNSUBSCRIBED', customFields: { unsubscribeReason: 'Too many emails' } });
  });

  it('grades address quality', () => {
    const q = (o: Record<string, string>) => {
      const r = mapRow(row({ Email: 'a@b.co', ...o }), mapping, { now });
      return r.ok ? r.record.emailValidation : null;
    };
    expect(q({ 'Email Validation Result': 'invalid' })).toBe('INVALID');
    expect(q({ 'Email Validation Result': 'unknown' })).toBe('RISKY');
    expect(q({ 'Email Validation Result': 'valid', 'Role Email': 'true' })).toBe('RISKY');
    expect(q({ 'Email Validation Result': 'valid', 'Email Validation Confidence': '75' })).toBe('RISKY');
    expect(q({ 'Email Validation Result': 'valid', 'Email Validation Confidence': '90' })).toBe('VALID');
    expect(q({})).toBe('UNCHECKED');
  });

  it('prefers the row’s own source over the import name', () => {
    const r = mapRow(row({ Email: 'a@b.co', 'Origin Source Label': 'Magic AI Editor App' }), mapping, { defaultSource: 'Encharge import', now });
    expect(r.ok && r.record.source).toBe('Magic AI Editor App');
  });

  it('skips rows without a usable email', () => {
    expect(mapRow(row({ Email: 'not-an-email' }), mapping)).toEqual({ ok: false, reason: 'Invalid email address' });
    expect(mapRow(row({}), mapping)).toEqual({ ok: false, reason: 'No email address' });
  });

  it('summarises a file for the preview', () => {
    const s = summarise([
      mapRow(row({ Email: 'a@b.co', Tags: 'x,y' }), mapping, { now }),
      mapRow(row({ Email: 'a@b.co', Tags: 'x' }), mapping, { now }),
      mapRow(row({ Email: 'c@d.co', 'Marketing Emails': 'Opted out', 'Email Validation Result': 'invalid' }), mapping, { now }),
      mapRow(row({ Email: '' }), mapping, { now }),
    ]);
    expect(s).toMatchObject({ total: 4, valid: 3, skipped: 1, duplicates: 1, unsubscribed: 1, invalidAddresses: 1 });
    expect(s.tags.map((t) => [t.name, t.count])).toEqual([['x', 2], ['y', 1]]);
  });
});

describe('sanitizeRecord', () => {
  it('re-validates untrusted input', () => {
    const rec = sanitizeRecord({
      email: 'A@B.CO', firstName: 'x'.repeat(500), status: 'ADMIN', emailValidation: 'GREAT',
      tags: ['a, b', 42], createdAt: '2999-01-01T00:00:00Z', customFields: { 'bad key!': 'v', ok: 'yes' },
    })!;
    expect(rec.email).toBe('a@b.co');
    expect(rec.firstName!.length).toBe(80);
    expect(rec.status).toBe('SUBSCRIBED');
    expect(rec.emailValidation).toBe('UNCHECKED');
    expect(rec.tags).toEqual(['a', 'b', '42']);
    expect(rec.createdAt).toBeNull();
    expect(rec.customFields).toEqual({ badkey: 'v', ok: 'yes' });
    expect(sanitizeRecord({ email: 'nope' })).toBeNull();
  });
});
