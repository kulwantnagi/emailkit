import { describe, it, expect } from 'vitest';
import { durationMs, sequenceStepDueAt } from './delay';

describe('delay math', () => {
  it('converts workflow delay units', () => {
    expect(durationMs(2, 'hours')).toBe(2 * 60 * 60 * 1000);
    expect(durationMs(1, 'weeks')).toBe(7 * 24 * 60 * 60 * 1000);
    expect(durationMs(5, 'bogus')).toBe(5 * 60 * 1000);
    expect(durationMs(-3, 'days')).toBe(0);
  });

  it('schedules a sequence step from the given time, not the wall clock', () => {
    const from = new Date('2026-01-01T00:00:00Z');
    expect(sequenceStepDueAt({ delayDays: 1, delayHours: 6 }, from).toISOString()).toBe('2026-01-02T06:00:00.000Z');
    expect(sequenceStepDueAt(null, from)).toEqual(from);
  });
});
