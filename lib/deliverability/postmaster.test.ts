import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    postmasterConnection: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), upsert: vi.fn() },
    emailSetting: { findUnique: vi.fn() },
  },
}));
vi.mock('./alerts', () => ({ raiseAlert: vi.fn(), resolveAlertsOfKind: vi.fn() }));
vi.mock('./sending-stop', () => ({ stopSending: vi.fn(async () => true), coverWithPostmasterStop: vi.fn(async () => false) }));
vi.mock('./campaign-guard', () => ({ POSTMASTER_REASON_PREFIX: 'Gmail spam rate', pauseSendingCampaigns: vi.fn(async () => 2), postmasterPausedCount: vi.fn(async () => 0) }));

import { db } from '@/lib/db';
import { encryptSecret } from '@/lib/crypto/vault';
import { raiseAlert, resolveAlertsOfKind } from './alerts';
import { stopSending } from './sending-stop';
import { pauseSendingCampaigns, postmasterPausedCount } from './campaign-guard';
import {
  POSTMASTER_SCOPE,
  confirmConnection,
  enforcePostmaster,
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

/** The stored connection row (confirmed, nothing read yet, unless overridden). update() writes to it. */
let row: Record<string, any> | null = null;
function connection(o: Record<string, unknown> = {}) {
  row = {
    id: 'default',
    refreshToken: encryptSecret('1//REFRESH-TOKEN-SECRET'),
    domain: 'example.com',
    confirmedAt: new Date('2026-12-01T00:00:00Z'),
    lastReadAt: null,
    lastCheckedAt: null,
    lastDataDate: null,
    lastActedDate: null,
    lastSpamRate: null,
    ...o,
  };
}
const updates = () => mocked.postmasterConnection.update.mock.calls.map((c: any) => c[0].data);

beforeEach(() => {
  vi.clearAllMocks();
  process.env.AUTH_SECRET = SECRET;
  process.env.GOOGLE_CLIENT_ID = 'client-id.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'client-secret';
  connection();
  mocked.postmasterConnection.findUnique.mockImplementation(async () => (row ? { ...row } : null));
  mocked.postmasterConnection.update.mockImplementation(async ({ data }: any) => Object.assign(row!, data));
  mocked.emailSetting.findUnique.mockResolvedValue({ fromEmail: 'news@example.com', stoppedForPostmasterDate: null });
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
    expect(stopSending).toHaveBeenCalledWith('Gmail spam rate of 0.30% (limit 0.30%)', NOW, '2026-12-23');
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
    expect(raiseAlert).toHaveBeenCalledWith('postmaster_spam', 'postmaster_spam:example.com:2026-12-23', expect.stringContaining('0.30%'));
    expect(updates()[0]).toEqual({
      lastSpamRate: 0.003,
      lastDataDate: '2026-12-23',
      lastReadAt: NOW,
      lastCheckedAt: NOW,
      lastError: null,
      domain: 'example.com',
    });
    expect(row!.lastActedDate).toBe('2026-12-23');
  });

  it('0.0008 pauses sending campaigns for that figure date', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.0008) as any);
    expect(pauseSendingCampaigns).toHaveBeenCalledWith('Gmail spam rate of 0.08% (limit 0.08%)', NOW, '2026-12-23');
    expect(stopSending).not.toHaveBeenCalled();
    expect(raiseAlert).toHaveBeenCalledWith('postmaster_spam', 'postmaster_spam:example.com:2026-12-23', expect.stringContaining('paused'));
  });

  it('a pause retry counts campaigns already paused for this date', async () => {
    (pauseSendingCampaigns as any).mockResolvedValueOnce(0);
    (postmasterPausedCount as any).mockResolvedValueOnce(3);
    await runPostmasterCheck(NOW, googleFetcher(0.001) as any);
    expect(postmasterPausedCount).toHaveBeenCalledWith('2026-12-23');
    expect(raiseAlert).toHaveBeenCalledWith('postmaster_spam', 'postmaster_spam:example.com:2026-12-23', expect.stringContaining('Sending campaigns are paused'));
  });

  it('raises the alert for a new over-limit figure with zero campaigns paused', async () => {
    (pauseSendingCampaigns as any).mockResolvedValueOnce(0);
    await runPostmasterCheck(NOW, googleFetcher(0.001) as any);
    expect(raiseAlert).toHaveBeenCalledWith('postmaster_spam', 'postmaster_spam:example.com:2026-12-23', expect.stringContaining('No campaign was sending'));
    expect(row!.lastActedDate).toBe('2026-12-23');
  });

  it('0.0007 is fine: nothing stops, the alert clears', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.0007) as any);
    expect(stopSending).not.toHaveBeenCalled();
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
    expect(resolveAlertsOfKind).toHaveBeenCalledWith('postmaster_spam');
    expect(row!.lastActedDate).toBe('2026-12-23');
  });

  it('API error leaves sending as it was', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.01, { statsStatus: 500 }) as any);
    expect(stopSending).not.toHaveBeenCalled();
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
    expect(resolveAlertsOfKind).not.toHaveBeenCalled();
    expect(updates()).toHaveLength(1);
    expect(Object.keys(updates()[0]).sort()).toEqual(['lastCheckedAt', 'lastError']);
    expect(updates()[0].lastError).toMatch(/500/);
  });

  it('a revoked refresh token is stored as an error without the token', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.01, { tokenStatus: 400 }) as any);
    const { lastError } = updates()[0];
    expect(lastError).toMatch(/invalid_grant/);
    expect(lastError).not.toMatch(/REFRESH-TOKEN|ya29/);
    expect(stopSending).not.toHaveBeenCalled();
  });

  it('does nothing without a connection', async () => {
    row = null;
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
  it('unconfirmed connection never blocks or pauses, and does not use up the figure', async () => {
    connection({ confirmedAt: null });
    await runPostmasterCheck(NOW, googleFetcher(0.05) as any);
    expect(stopSending).not.toHaveBeenCalled();
    expect(pauseSendingCampaigns).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
    expect(row).toMatchObject({ lastSpamRate: 0.05, lastDataDate: '2026-12-23', lastActedDate: null });
  });

  it('same date read twice acts once', async () => {
    await runPostmasterCheck(NOW, googleFetcher(0.004) as any);
    expect(stopSending).toHaveBeenCalledTimes(1);
    // The next morning Google still reports 2026-12-23 as its latest day.
    await runPostmasterCheck(new Date('2026-12-26T06:00:00Z'), googleFetcher(0.004) as any);
    expect(stopSending).toHaveBeenCalledTimes(1);
    expect(raiseAlert).toHaveBeenCalledTimes(1);
    expect(row!.lastReadAt).toEqual(new Date('2026-12-26T06:00:00Z')); // still read and stored
  });

  it('when stopSending throws, the next tick acts on the same day', async () => {
    (stopSending as any).mockRejectedValueOnce(new Error('database is locked'));
    await expect(runPostmasterCheck(NOW, googleFetcher(0.004) as any)).rejects.toThrow('database is locked');
    expect(row!.lastActedDate).toBeNull();
    // A minute later: today's read is done, so Google is not asked again, but the figure is enforced.
    const fetcher = googleFetcher(0.004);
    await runPostmasterCheck(new Date(NOW.getTime() + 60_000), fetcher as any);
    expect(fetcher).not.toHaveBeenCalled();
    expect(stopSending).toHaveBeenCalledTimes(2);
    expect(row!.lastActedDate).toBe('2026-12-23');
  });

  it('lifting a bounce stop does not suppress a Postmaster block', async () => {
    // A Phase 1 bounce stop was lifted on day 24; no Postmaster stop was ever made.
    connection({ lastActedDate: '2026-12-22' });
    mocked.emailSetting.findUnique.mockResolvedValue({
      fromEmail: 'news@example.com',
      sendingStopLiftedAt: new Date('2026-12-24T09:00:00Z'),
      stoppedForPostmasterDate: null,
    });
    await runPostmasterCheck(NOW, googleFetcher(0.004) as any);
    expect(stopSending).toHaveBeenCalledWith('Gmail spam rate of 0.40% (limit 0.30%)', NOW, '2026-12-23');
    expect(row!.lastActedDate).toBe('2026-12-23');
  });

  it('lift of Postmaster stop for day D: same D not re-blocked, D+1 blocks', async () => {
    // The check stopped sending for day 23, and an admin lifted it. stoppedForPostmasterDate stays '2026-12-23'.
    connection({ lastActedDate: '2026-12-22', lastDataDate: '2026-12-23', lastSpamRate: 0.004 });
    mocked.emailSetting.findUnique.mockResolvedValue({ fromEmail: 'news@example.com', stoppedForPostmasterDate: '2026-12-23' });
    await enforcePostmaster(NOW);
    expect(stopSending).not.toHaveBeenCalled();
    expect(raiseAlert).not.toHaveBeenCalled();
    expect(row!.lastActedDate).toBe('2026-12-23'); // the lift settles this figure
    // The next figure, day 24, is still over the limit: it blocks.
    connection({ lastActedDate: '2026-12-23', lastDataDate: '2026-12-24', lastSpamRate: 0.004 });
    await enforcePostmaster(new Date('2026-12-26T06:00:00Z'));
    expect(stopSending).toHaveBeenCalledWith(expect.any(String), new Date('2026-12-26T06:00:00Z'), '2026-12-24');
    expect(row!.lastActedDate).toBe('2026-12-24');
  });

  it('a stop already on for another reason is not marked acted, so a later lift still blocks', async () => {
    (stopSending as any).mockResolvedValueOnce(false);
    await runPostmasterCheck(NOW, googleFetcher(0.004) as any);
    expect(raiseAlert).toHaveBeenCalledWith('postmaster_spam', 'postmaster_spam:example.com:2026-12-23', expect.stringContaining('another reason'));
    expect(row!.lastActedDate).toBeNull();
    // The other stop is lifted; the next check enforces the same figure.
    await enforcePostmaster(new Date(NOW.getTime() + 60_000));
    expect(stopSending).toHaveBeenCalledTimes(2);
    expect(row!.lastActedDate).toBe('2026-12-23');
  });

  it('skips the Google read when today was already read', async () => {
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

describe('enforcePostmaster after confirming', () => {
  it('confirming with a stored 0.003 figure blocks immediately', async () => {
    // Read while unconfirmed: observed only.
    connection({ confirmedAt: null });
    await runPostmasterCheck(NOW, googleFetcher(0.003) as any);
    expect(stopSending).not.toHaveBeenCalled();
    // The admin confirms; the confirm route then enforces the figure on screen.
    mocked.postmasterConnection.updateMany.mockImplementation(async ({ data }: any) => {
      Object.assign(row!, data);
      return { count: 1 };
    });
    await confirmConnection(NOW);
    await enforcePostmaster(NOW);
    expect(stopSending).toHaveBeenCalledWith('Gmail spam rate of 0.30% (limit 0.30%)', NOW, '2026-12-23');
    expect(raiseAlert).toHaveBeenCalledWith('postmaster_spam', 'postmaster_spam:example.com:2026-12-23', expect.any(String));
    expect(row!.lastActedDate).toBe('2026-12-23');
  });

  it('does nothing while unconfirmed or before any read', async () => {
    connection({ confirmedAt: null, lastSpamRate: 0.01, lastDataDate: '2026-12-23' });
    await enforcePostmaster(NOW);
    connection({ lastSpamRate: null, lastDataDate: null });
    await enforcePostmaster(NOW);
    expect(stopSending).not.toHaveBeenCalled();
    expect(mocked.postmasterConnection.update).not.toHaveBeenCalled();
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
    expect(update).toMatchObject({ confirmedAt: null, lastDataDate: null, lastActedDate: null, lastSpamRate: null });
    expect(create).toMatchObject({ confirmedAt: null });
    expect(update.refreshToken).toMatch(/^enc:v1:/);
  });
});
