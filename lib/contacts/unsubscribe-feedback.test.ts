import { describe, expect, it } from 'vitest';
import { MAX_COMMENT_LENGTH, normalizeEmail, parseUnsubscribeFeedback } from './unsubscribe-feedback';

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Jo@Example.COM ')).toBe('jo@example.com');
  });

  it('rejects values that are not an email', () => {
    expect(normalizeEmail('not-an-email')).toBeNull();
    expect(normalizeEmail('')).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
    expect(normalizeEmail(`${'a'.repeat(250)}@x.co`)).toBeNull();
  });
});

describe('parseUnsubscribeFeedback', () => {
  it('accepts a full answer set', () => {
    const result = parseUnsubscribeFeedback({
      reason: 'too_many',
      preferredFrequency: 'monthly',
      comment: '  Fewer promos please  ',
    });
    expect(result).toEqual({
      ok: true,
      value: {
        reason: 'too_many',
        preferredFrequency: 'monthly',
        comment: 'Fewer promos please',
      },
    });
  });

  it('treats frequency and comment as optional', () => {
    const result = parseUnsubscribeFeedback({ reason: 'other', comment: '   ' });
    expect(result).toEqual({
      ok: true,
      value: { reason: 'other', preferredFrequency: null, comment: null },
    });
  });

  it('requires a known reason', () => {
    expect(parseUnsubscribeFeedback({}).ok).toBe(false);
    expect(parseUnsubscribeFeedback({ reason: 'made_up' }).ok).toBe(false);
  });

  it('rejects an unknown frequency and an over-long comment', () => {
    expect(
      parseUnsubscribeFeedback({ reason: 'other', preferredFrequency: 'hourly' }).ok
    ).toBe(false);
    expect(
      parseUnsubscribeFeedback({
        reason: 'other',
        comment: 'x'.repeat(MAX_COMMENT_LENGTH + 1),
      }).ok
    ).toBe(false);
    expect(parseUnsubscribeFeedback(null).ok).toBe(false);
  });
});
