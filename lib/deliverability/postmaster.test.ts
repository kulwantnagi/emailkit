import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    postmasterConnection: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), upsert: vi.fn() },
    emailSetting: { findUnique: vi.fn() },
  },
}));
vi.mock('./alerts', () => ({ raiseAlert: vi.fn(), resolveAlert: vi.fn() }));
vi.mock('./sending-stop', () => ({ stopSending: vi.fn(async () => true) }));
vi.mock('./campaign-guard', () => ({ pauseSendingCampaigns: vi.fn(async () => 2) }));

import { db } from '@/lib/db';
import { encryptSecret } from '@/lib/crypto/vault';
import { raiseAlert, resolveAlert } from './alerts';
import { stopSending } from './sending-stop';
import { pauseSendingCampaigns } from './campaign-guard';
import {
  POSTMASTER_SCOPE,
  confirmConnection,
  exchangeCode,
  judgePostmaster,
  postmasterAuthUrl,
  readSpamRate,
  runPostmasterCheck,
  sanitizeError,
  signState,
  verifyState,
} from './postmaster';

const mocked = db as any;
const NOW = new Date('2026-12-25T06:00:00Z');
const SECRET = 'test-auth-secret-of-enough-length';

// Shaped as Google documents QueryDomainStatsResponse / DomainStat / StatisticValue (v2):
// https://developers.google.com/workspace/gmail/postmaster/reference/rest/v2/QueryDomainStatsResponse
function statsResponse(stats: Array<{ day: number; value: Record<string, unknown> }>) {
  return {
    domainStats: stats.map((s, i) => ({
      name: `domains/example.com/domainStats/opaque${i}`,
      metric: 'spam_rate',
      date: { year: 2026, month: 12, day: s.day },
      value: s.value,
    })),
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A fetcher that answers the token refresh and then the stats query. */
function googleFetcher(rate: number | null, opts: { statsStatus?: number; tokenStatus?: number } = {}) {
  return vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      if (opts.tokenStatus && opts.tokenStatus !== 200) {
        return json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, opts.tokenStatus);
      }
      return json({ access_token: 'ya29.ACCESS-TOKEN-SECRET', expires_in: 3599, token_type: 'Bearer' });
    }
    if (opts.statsStatus && opts.statsStatus !== 200) {
      return json({ error: { code: opts.statsStatus, message: 'Request had insufficient authentication scopes.', status: 'PERMISSION_DENIED' } }, opts.statsStatus);
    }
    if (rate === null) return json({});
    return json(statsResponse([{ day: 22, value: { doubleValue: 0.0001 } }, { day: 23, value: { doubleValue: rate } }]));
  });
}

/** The stored connection: confirmed by an admin, nothing read yet, unless overridden. */
function connection(o: Record<string, unknown> = {}) {
  mocked.postmasterConnection.findUnique.mockResolvedValue({
    id: 'default',
    refreshToken: encryptSecret('1//REFRESH-TOKEN-SECRET'),
    domain: 'example.com',
    confirmedAt: new Date('2026-12-01T00:00:00Z'),
    lastReadAt: null,
    lastCheckedAt: null,
    lastDataDate: null,
    ...o,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.AUTH_SECRET = SECRET;
  process.env.GOOGLE_CLIENT_ID = 'client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'client-secret';
  connection();
  mocked.postmasterConnection.update.mockResolvedValue({});
  mocked.emailSetting.findUnique.mockResolvedValue({ fromEmail: 'news@example.com', sendingStopLiftedAt: null });
});

describe('judgePostmaster', () => {
  it('0.0008 pauses', () => expect(judgePostmaster(0.0008)).toBe('pause'));
  it('0.003 blocks', () => expect(judgePostmaster(0.003)).toBe('block'));
  it('0.0007 is fine', () => expect(judgePostmaster(0.0007)).toBeNull());
});

describe('postmasterAuthUrl', () => {
  it('auth url asks for offline access', () => {
    const url = new URL(postmasterAuthUrl('the-state', 'https://kit.example.com/api/postmaster/callback'));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe(POSTMASTER_SCOPE);
    expect(POSTMASTER_SCOPE).toBe('https://www.googleapis.com/auth/postmaster.traffic.readonly');
    expect(url.searchParams.get('state')).toBe('the-state');
    expect(url.searchParams.get('client_id')).toBe('client-id.apps.googleusercontent.com');
    expect(url.searchParams.get('redirect_uri')).toBe('https://kit.example.com/api/postmaster/callback');
  });
});

describe('OAuth state', () => {
  it('accepts a fresh state for the same admin', () => {
    const state = signState('user-1', NOW);
    expect(verifyState(state, 'user-1', new Date(NOW.getTime() + 60_000))).toBe(true);
  });
  it('rejects a state for another user', () => {
    expect(verifyState(signState('user-1', NOW), 'user-2', NOW)).toBe(false);
  });
  it('rejects an expired state (over 10 minutes)', () => {
    const state = signState('user-1', NOW);
    expect(verifyState(state, 'user-1', new Date(NOW.getTime() + 10 * 60_000 + 1))).toBe(false);
  });
  it('rejects a tampered or unsigned state', () => {
    const state = signState('user-1', NOW);
    const [body, sig] = state.split('.');
    const forged = Buffer.from(JSON.stringify({ u: 'user-1', e: NOW.getTime() + 9e9, n: 'x' })).toString('base64url');
    expect(verifyState(`${forged}.${sig}`, 'user-1', NOW)).toBe(false);
    expect(verifyState(`${body}.${sig.slice(0, -2)}AA`, 'user-1', NOW)).toBe(false);
    expect(verifyState(body, 'user-1', NOW)).toBe(false);
    expect(verifyState('', 'user-1', NOW)).toBe(false);
    expect(verifyState(null, 'user-1', NOW)).toBe(false);
  });
  it('rejects a state signed with another secret', () => {
    const state = signState('user-1', NOW);
    process.env.AUTH_SECRET = 'a-different-secret-entirely';
    expect(verifyState(state, 'user-1', NOW)).toBe(false);
  });
});

describe('exchangeCode', () => {
  it('posts the code and returns the refresh token', async () => {
    const fetcher = vi.fn(async () => json({ access_token: 'ya29.x', refresh_token: '1//r', expires_in: 3599 }));
    await expect(exchangeCode('the-code', 'https://kit/cb', fetcher as any)).resolves.toEqual({ refreshToken: '1//r' });
    const [url, init] = fetcher.mock.calls[0] as any;
    expect(url).toBe('https://oauth2.googleapis.com/token');
    const body = new URLSearchParams(init.body);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('the-code');
    expect(body.get('redirect_uri')).toBe('https://kit/cb');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it('fails when Google gives no refresh token', async () => {
    const fetcher = vi.fn(async () => json({ access_token: 'ya29.x' }));
    await expect(exchangeCode('c', 'https://kit/cb', fetcher as any)).rejects.toThrow(/refresh token/);
  });
});

describe('readSpamRate', () => {
  it('queries v2 domainStats for SPAM_RATE and returns the latest day', async () => {
    const fetcher = googleFetcher(0.0012);
    await expect(readSpamRate('1//r', 'example.com', fetcher as any, NOW)).resolves.toEqual({ date: '2026-12-23', spamRate: 0.0012 });
    const [url, init] = fetcher.mock.calls[1] as any;
    expect(url).toBe('https://gmailpostmastertools.googleapis.com/v2/domains/example.com/domainStats:query');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer ya29.ACCESS-TOKEN-SECRET');
    const body = JSON.parse(init.body);
    expect(body.metricDefinitions).toEqual([{ name: 'spam_rate', baseMetric: { standardMetric: 'SPAM_RATE' } }]);
    expect(body.aggregationGranularity).toBe('DAILY');
    expect(body.timeQuery.dateRanges.dateRanges[0]).toEqual({
      start: { year: 2026, month: 12, day: 18 },
      end: { year: 2026, month: 12, day: 24 },
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it('reads floatValue too', async () => {
    const fetcher = vi.fn(async (url: any) =>
      String(url).includes('oauth2')
        ? json({ access_token: 'ya29.a' })
        : json(statsResponse([{ day: 24, value: { floatValue: 0.004 } }]))
    );
    await expect(readSpamRate('1//r', 'example.com', fetcher as any, NOW)).resolves.toEqual({ date: '2026-12-24', spamRate: 0.004 });
  });
  it('says so when Google has no data', async () => {
    const result = await readSpamRate('1//r', 'example.com', googleFetcher(null) as any, NOW);
    expect(result).toEqual({ error: expect.stringMatching(/no spam rate/i) });
  });
  it('never puts a token in the error', async () => {
    const result = (await readSpamRate('1//REFRESH-TOKEN-SECRET', 'example.com', googleFetcher(0, { statsStatus: 403 }) as any, NOW)) as any;
    expect(result.error).toMatch(/403/);
    expect(result.error).not.toMatch(/ya29|REFRESH-TOKEN|ACCESS-TOKEN/);
  });
  it('turns a network failure into an error', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('fetch failed');
    });
    await expect(readSpamRate('1//r', 'example.com', fetcher as any, NOW)).resolves.toEqual({ error: expect.any(String) });
  });
});

describe('sanitizeError', () => {
  it('strips tokens and caps the length', () => {
    const out = sanitizeError(`bad ya29.a0AfB_byC-xyz and 1//0gLongRefresh-token_value ${'x'.repeat(500)}`);
    expect(out).not.toMatch(/ya29|1\/\/0g/);
    expect(out.length).toBeLessThanOrEqual(200);
  });
});

describe('runPostmasterCheck', () => {
  it('confirmed connection blocks at 0.003: stops sending with the reason and raises the alert', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.003) as any);
    expect(stopSending).toHaveBeenCalledWith('Gmail spam rate of 0.30% (limit 0.30%)', NOW);
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
    expect(raiseAlert).toHaveBeenCalledWith('postmaster_spam', 'postmaster_spam:example.com', expect.stringContaining('0.30%'));
    expect(mocked.postmasterConnection.update).toHaveBeenCalledWith({
      where: { id: 'default' },
      data: {
        lastSpamRate: 0.003,
        lastDataDate: '2026-12-23',
        lastReadAt: NOW,
        lastCheckedAt: NOW,
        lastError: null,
        domain: 'example.com',
      },
    });
  });

  it('0.0008 pauses sending campaigns with the reason', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.0008) as any);
    // Campaigns resumed on or after the data day (2026-12-23) are left running.
    expect(pauseSendingCampaigns).toHaveBeenCalledWith('Gmail spam rate of 0.08% (limit 0.08%)', NOW, new Date('2026-12-23T00:00:00Z'));
    expect(stopSending).not.toHaveBeenCalled();
    expect(raiseAlert).toHaveBeenCalledWith('postmaster_spam', 'postmaster_spam:example.com', expect.any(String));
  });

  it('0.0007 is fine: nothing stops, the alert clears', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.0007) as any);
    expect(stopSending).not.toHaveBeenCalled();
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
    expect(resolveAlert).toHaveBeenCalledWith('postmaster_spam:example.com');
  });

  it('API error leaves sending as it was', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.01, { statsStatus: 500 }) as any);
    expect(stopSending).not.toHaveBeenCalled();
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
    expect(resolveAlert).not.toHaveBeenCalled();
    const data = mocked.postmasterConnection.update.mock.calls[0][0].data;
    expect(Object.keys(data).sort()).toEqual(['lastCheckedAt', 'lastError']);
    expect(data.lastError).toMatch(/500/);
  });

  it('a revoked refresh token is stored as an error without the token', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.01, { tokenStatus: 400 }) as any);
    const { lastError } = mocked.postmasterConnection.update.mock.calls[0][0].data;
    expect(lastError).toMatch(/invalid_grant/);
    expect(lastError).not.toMatch(/REFRESH-TOKEN|ya29/);
    expect(stopSending).not.toHaveBeenCalled();
  });

  it('does nothing without a connection', async () => {
    mocked.postmasterConnection.findUnique.mockResolvedValue(null);
    const fetcher = googleFetcher(0.01);
    await runPostmasterCheck(NOW, fetcher as any);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does nothing when the Google client is not configured', async () => {
    delete process.env.GOOGLE_CLIENT_SECRET;
    const fetcher = googleFetcher(0.01);
    await runPostmasterCheck(NOW, fetcher as any);
    expect(fetcher).not.toHaveBeenCalled();
    expect(mocked.postmasterConnection.findUnique).not.toHaveBeenCalled();
  });
});

describe('runPostmasterCheck acts once per figure', () => {
  it('unconfirmed connection never blocks or pauses, but stores the rate', async () => {
    connection({ confirmedAt: null });
    await runPostmasterCheck(NOW, googleFetcher(0.05) as any);
    expect(stopSending).not.toHaveBeenCalled();
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
    expect(mocked.postmasterConnection.update.mock.calls[0][0].data).toMatchObject({ lastSpamRate: 0.05, lastDataDate: '2026-12-23' });
    connection({ confirmedAt: null });
    await runPostmasterCheck(NOW, googleFetcher(0.001) as any);
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
  });

  it('same date read twice acts once', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.004) as any);
    expect(stopSending).toHaveBeenCalledTimes(1);
    // The next morning Google still reports 2026-12-23 as its latest day.
    connection({ lastDataDate: '2026-12-23', lastReadAt: NOW });
    await runPostmasterCheck(new Date('2026-12-26T06:00:00Z'), googleFetcher(0.004) as any);
    expect(stopSending).toHaveBeenCalledTimes(1);
    expect(raiseAlert).toHaveBeenCalledTimes(1);
    expect(mocked.postmasterConnection.update).toHaveBeenCalledTimes(2); // still stored
  });

  it('lift, then same date: no re-stop', async () => {
    // Day 23 is new to the check, but the admin lifted the stop on day 24, after seeing it.
    connection({ lastDataDate: '2026-12-22' });
    mocked.emailSetting.findUnique.mockResolvedValue({ fromEmail: 'news@example.com', sendingStopLiftedAt: new Date('2026-12-24T09:00:00Z') });
    await runPostmasterCheck(NOW, googleFetcher(0.004) as any);
    expect(stopSending).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
    // A lift on day 23 itself also covers day 23's figure.
    mocked.emailSetting.findUnique.mockResolvedValue({ fromEmail: 'news@example.com', sendingStopLiftedAt: new Date('2026-12-23T22:00:00Z') });
    await runPostmasterCheck(NOW, googleFetcher(0.004) as any);
    expect(stopSending).not.toHaveBeenCalled();
    // A lift before the data day does not.
    mocked.emailSetting.findUnique.mockResolvedValue({ fromEmail: 'news@example.com', sendingStopLiftedAt: new Date('2026-12-22T09:00:00Z') });
    await runPostmasterCheck(NOW, googleFetcher(0.004) as any);
    expect(stopSending).toHaveBeenCalledTimes(1);
  });

  it('no alert when every sending campaign was resumed after the data day', async () => {
    (pauseSendingCampaigns as any).mockResolvedValueOnce(0);
    await runPostmasterCheck(NOW, googleFetcher(0.001) as any);
    expect(raiseAlert).not.toHaveBeenCalled();
  });

  it('skips when today was already read', async () => {
    connection({ lastReadAt: new Date('2026-12-25T06:00:00Z') });
    const fetcher = googleFetcher(0.004);
    await runPostmasterCheck(new Date('2026-12-25T06:30:00Z'), fetcher as any);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('a missed 06:00 tick is caught up later in the hour', async () => {
    connection({ lastReadAt: new Date('2026-12-24T06:00:00Z') });
    const fetcher = googleFetcher(0.0001);
    await runPostmasterCheck(new Date('2026-12-25T06:17:00Z'), fetcher as any);
    expect(fetcher).toHaveBeenCalled();
  });

  it('retries a failed read at most every 10 minutes', async () => {
    connection({ lastCheckedAt: new Date('2026-12-25T06:00:00Z') });
    const fetcher = googleFetcher(0.0001);
    await runPostmasterCheck(new Date('2026-12-25T06:09:00Z'), fetcher as any);
    expect(fetcher).not.toHaveBeenCalled();
    await runPostmasterCheck(new Date('2026-12-25T06:10:00Z'), fetcher as any);
    expect(fetcher).toHaveBeenCalled();
  });
});

describe('confirmConnection', () => {
  it('sets confirmedAt only once a rate has been read', async () => {
    mocked.postmasterConnection.updateMany.mockResolvedValue({ count: 1 });
    await expect(confirmConnection(NOW)).resolves.toBe(true);
    expect(mocked.postmasterConnection.updateMany).toHaveBeenCalledWith({
      where: { id: 'default', lastSpamRate: { not: null } },
      data: { confirmedAt: NOW },
    });
    mocked.postmasterConnection.updateMany.mockResolvedValue({ count: 0 });
    await expect(confirmConnection(NOW)).resolves.toBe(false);
  });

  it('reconnecting resets confirmedAt', async () => {
    const { saveConnection } = await import('./postmaster');
    await saveConnection('1//new', 'example.com', NOW);
    const { create, update } = mocked.postmasterConnection.upsert.mock.calls[0][0];
    expect(update).toMatchObject({ confirmedAt: null, lastDataDate: null, lastSpamRate: null });
    expect(create).toMatchObject({ confirmedAt: null });
    expect(update.refreshToken).toMatch(/^enc:v1:/);
  });
});
