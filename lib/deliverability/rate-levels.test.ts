import { describe, expect, it } from 'vitest';
import { describeVerdict, judgeRates } from './rate-levels';

describe('judgeRates', () => {
  it('pauses past 2.5% bounces with at least 5', () =>
    expect(judgeRates({ sent: 200, bounced: 6, complained: 0, refused: 0, unsubscribed: 0 }, 'pause'))
      .toEqual({ level: 'pause', metric: 'bounce', rate: 0.03, limit: 0.025 }));
  it('does not pause below the minimum count', () =>
    expect(judgeRates({ sent: 40, bounced: 0, complained: 1, refused: 0, unsubscribed: 0 }, 'pause')).toBeNull());
  it('blocks past 0.3% complaints with at least 3', () =>
    expect(judgeRates({ sent: 900, bounced: 0, complained: 3, refused: 0, unsubscribed: 0 }, 'block')?.metric).toBe('complaint'));
  it('block level ignores unsubscribes', () =>
    expect(judgeRates({ sent: 100, bounced: 0, complained: 0, refused: 0, unsubscribed: 50 }, 'block')).toBeNull());
  it('checks bounce before complaint', () =>
    expect(judgeRates({ sent: 100, bounced: 10, complained: 5, refused: 0, unsubscribed: 0 }, 'pause')?.metric).toBe('bounce'));
  it('zero sent is null', () =>
    expect(judgeRates({ sent: 0, bounced: 9, complained: 9, refused: 9, unsubscribed: 9 }, 'pause')).toBeNull());
});

describe('describeVerdict', () => {
  it('describes a verdict', () =>
    expect(describeVerdict({ level: 'pause', metric: 'bounce', rate: 0.03, limit: 0.025 })).toBe('Bounce rate of 3.00% (limit 2.50%)'));
});
