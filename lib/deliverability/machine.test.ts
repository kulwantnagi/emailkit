import { describe, expect, it } from 'vitest';
import { isLikelyMachine } from './machine';
import { LIMITS } from './limits';

const sentAt = new Date('2026-12-01T10:00:00Z');
const at = (ms: number) => sentAt.getTime() + ms;
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36';

describe('isLikelyMachine', () => {
  it('missing user agent is machine', () => {
    expect(isLikelyMachine({ userAgent: null, sentAt, now: at(10 * 60_000) })).toBe(true);
    expect(isLikelyMachine({ userAgent: '', sentAt, now: at(10 * 60_000) })).toBe(true);
  });

  it('Safe Links user agent is machine', () => {
    expect(isLikelyMachine({ userAgent: 'Mozilla/5.0 Microsoft Office Safelinks', sentAt, now: at(10 * 60_000) })).toBe(true);
  });

  it.each(['python-requests/2.31', 'curl/8.4.0', 'Java/17.0.2', 'okhttp/4.9', 'Go-http-client/1.1', 'HeadlessChrome/120', 'Googlebot/2.1', 'Barracuda Sentinel', 'Mimecast', 'Proofpoint URL Defense'])(
    '%s is machine',
    (userAgent) => {
      expect(isLikelyMachine({ userAgent, sentAt, now: at(10 * 60_000) })).toBe(true);
    }
  );

  it('a person after 3 minutes is not machine', () => {
    expect(isLikelyMachine({ userAgent: CHROME, sentAt, now: at(3 * 60_000) })).toBe(false);
  });

  it('a person within 120 s is machine', () => {
    expect(isLikelyMachine({ userAgent: CHROME, sentAt, now: at(LIMITS.SCANNER_WINDOW_MS - 1000) })).toBe(true);
  });

  it('GoogleImageProxy after the window counts as a person', () => {
    const ua = 'Mozilla/5.0 (Windows NT 5.1; rv:11.0) Gecko Firefox/11.0 (via ggpht.com GoogleImageProxy)';
    expect(isLikelyMachine({ userAgent: ua, sentAt, now: at(5 * 60_000) })).toBe(false);
  });

  it('counts the window from deliveredAt when it is known', () => {
    const deliveredAt = new Date(at(10 * 60_000));
    expect(isLikelyMachine({ userAgent: CHROME, sentAt, deliveredAt, now: at(10 * 60_000 + 30_000) })).toBe(true);
    expect(isLikelyMachine({ userAgent: CHROME, sentAt, deliveredAt, now: at(10 * 60_000 + 3 * 60_000) })).toBe(false);
  });
});
