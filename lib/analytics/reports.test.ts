import { describe, expect, it } from 'vitest';
import { breakdown, rate, summariseLinkClicks } from './reports';

describe('summariseLinkClicks', () => {
  it('counts total and unique clicks per link, most-clicked first', () => {
    expect(
      summariseLinkClicks([
        { url: 'https://a.example', emailLogId: 'l1' },
        { url: 'https://a.example', emailLogId: 'l1' },
        { url: 'https://a.example', emailLogId: 'l2' },
        { url: 'https://b.example', emailLogId: 'l1' },
        { url: 'https://c.example', emailLogId: 'l3' },
        { url: 'https://c.example', emailLogId: 'l4' },
        { url: 'https://c.example', emailLogId: 'l5' },
      ])
    ).toEqual([
      { url: 'https://c.example', totalClicks: 3, uniqueClicks: 3 },
      { url: 'https://a.example', totalClicks: 3, uniqueClicks: 2 },
      { url: 'https://b.example', totalClicks: 1, uniqueClicks: 1 },
    ]);
    expect(summariseLinkClicks([])).toEqual([]);
  });
});

describe('rate', () => {
  it('rounds to one decimal and survives a zero denominator', () => {
    expect(rate(1, 3)).toBe(33.3);
    expect(rate(5, 0)).toBe(0);
    expect(rate(2, 2)).toBe(100);
  });
});

describe('breakdown', () => {
  it('lists every option, including ones nobody chose', () => {
    expect(
      breakdown(
        [
          { key: 'a', label: 'A' },
          { key: 'b', label: 'B' },
          { key: 'c', label: 'C' },
        ],
        { a: 3, c: 1, unknown: 9 }
      )
    ).toEqual([
      { key: 'a', label: 'A', count: 3, percent: 75 },
      { key: 'b', label: 'B', count: 0, percent: 0 },
      { key: 'c', label: 'C', count: 1, percent: 25 },
    ]);
  });
});
