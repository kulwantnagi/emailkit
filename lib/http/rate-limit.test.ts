import { describe, expect, it } from 'vitest';
import { clientAddress, decide } from './rate-limit';

const rule = { limit: 3, windowSeconds: 60 };
const t0 = new Date('2026-01-01T00:00:00Z');
const at = (seconds: number) => new Date(t0.getTime() + seconds * 1000);

describe('rate limit decision', () => {
  it('starts a window on the first request', () => {
    expect(decide(null, rule, t0)).toEqual({ allowed: true, reset: true, retryAfterSeconds: 0 });
  });

  it('allows up to the limit, then says how long to wait', () => {
    expect(decide({ windowStart: t0, count: 2 }, rule, at(10))).toEqual({ allowed: true, reset: false, retryAfterSeconds: 0 });
    expect(decide({ windowStart: t0, count: 3 }, rule, at(10))).toEqual({ allowed: false, reset: false, retryAfterSeconds: 50 });
  });

  it('starts over once the window has passed', () => {
    expect(decide({ windowStart: t0, count: 99 }, rule, at(60))).toEqual({ allowed: true, reset: true, retryAfterSeconds: 0 });
  });
});

describe('clientAddress', () => {
  it('prefers the Cloudflare header, then the first forwarded address', () => {
    expect(clientAddress(new Headers({ 'cf-connecting-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }))).toBe('1.1.1.1');
    expect(clientAddress(new Headers({ 'x-forwarded-for': '2.2.2.2, 3.3.3.3' }))).toBe('2.2.2.2');
    expect(clientAddress(new Headers())).toBe('unknown');
  });
});
