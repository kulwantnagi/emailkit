import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/db';
import { APP_URL } from '@/lib/config/app';
import { decryptSecret, encryptSecret } from '@/lib/crypto/vault';
import { LIMITS } from './limits';
import { raiseAlert, resolveAlertsOfKind } from './alerts';
import { coverWithPostmasterStop, stopSending } from './sending-stop';
import { POSTMASTER_REASON_PREFIX, pauseSendingCampaigns, postmasterPausedCount } from './campaign-guard';

/*
 * Google Postmaster Tools (R2.7): read the domain's Gmail spam rate once a day.
 *
 * Source (read 2026-12-25). Google's API reference lists only v2; v1's `domains.trafficStats`
 * (field `userReportedSpamRatio`, scope postmaster.readonly) is replaced by `domains.domainStats.query`,
 * and the v1 reference URL now serves the v2 page:
 *   https://developers.google.com/workspace/gmail/postmaster/reference/rest
 *   https://developers.google.com/workspace/gmail/postmaster/guides/migration-v2
 *   https://developers.google.com/workspace/gmail/postmaster/reference/rest/v2/domains.domainStats/query
 *   https://developers.google.com/workspace/gmail/postmaster/reference/rest/v2/QueryDomainStatsResponse
 *   https://developers.google.com/workspace/gmail/postmaster/reference/rest/v2/MetricDefinition
 *   https://developers.google.com/workspace/gmail/postmaster/reference/rest/v2/TimeQuery
 *   https://gmailpostmastertools.googleapis.com/$discovery/rest?version=v2   (scopes, StandardMetric enum)
 *   https://developers.google.com/identity/protocols/oauth2/web-server        (auth and token endpoints)
 *
 * Pinned:
 *   POST https://gmailpostmastertools.googleapis.com/v2/domains/{domain}/domainStats:query
 *   body  { metricDefinitions: [{ name, baseMetric: { standardMetric: 'SPAM_RATE' } }],
 *           timeQuery: { dateRanges: { dateRanges: [{ start: Date, end: Date }] } },
 *           aggregationGranularity: 'DAILY', pageSize }
 *   reply { domainStats: [{ name, metric, date: { year, month, day }, value: { doubleValue | floatValue | ... } }],
 *           nextPageToken }
 *   scope https://www.googleapis.com/auth/postmaster.traffic.readonly  ("Get email traffic metrics for the
 *         domains you have registered with Postmaster Tools"). v2 has no `postmaster.readonly`.
 * The user-reported spam rate is the SPAM_RATE standard metric. Its unit is not stated; it is read as a
 * ratio (0.003 = 0.3%), as v1's userReportedSpamRatio was.
 */

export const POSTMASTER_SCOPE = 'https://www.googleapis.com/auth/postmaster.traffic.readonly';
const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const API_BASE = 'https://gmailpostmastertools.googleapis.com/v2';
const TIMEOUT_MS = 30_000;
const CONNECTION_ID = 'default';
const METRIC_NAME = 'spam_rate';
const LOOKBACK_DAYS = 7; // Google reports with a lag of a day or two; take the latest day in this window
const DAY_MS = 24 * 60 * 60 * 1000;
const STATE_TTL_MS = 10 * 60 * 1000;
const ERROR_MAX = 200;

export type Fetcher = typeof fetch;

export function postmasterConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/** Built from the configured app URL, never from the request's Host header. */
export function postmasterRedirectUri(): string {
  return `${APP_URL}/api/postmaster/callback`;
}

export function postmasterAuthUrl(state: string, redirectUri: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: POSTMASTER_SCOPE,
    access_type: 'offline',
    prompt: 'consent', // so Google returns a refresh token even on a second connect
    state,
  });
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

// ---------- OAuth state: HMAC-signed, 10 minutes, bound to the admin's user id ----------

function stateKey(): Buffer {
  // The session signing secret (lib/auth/session.ts), under its own derived key.
  const secret = process.env.AUTH_SECRET || process.env.NEON_AUTH_COOKIE_SECRET;
  if (!secret) throw new Error('AUTH_SECRET is not set');
  return createHash('sha256').update(`postmaster-oauth-state:${secret}`).digest();
}

const mac = (body: string) => createHmac('sha256', stateKey()).update(body).digest();

export function signState(userId: string, now: Date = new Date()): string {
  const body = Buffer.from(
    JSON.stringify({ u: userId, e: now.getTime() + STATE_TTL_MS, n: randomBytes(16).toString('hex') })
  ).toString('base64url');
  return `${body}.${mac(body).toString('base64url')}`;
}

export function verifyState(state: string | null | undefined, userId: string, now: Date = new Date()): boolean {
  try {
    if (!state || !userId) return false;
    const [body, sig, extra] = state.split('.');
    if (!body || !sig || extra !== undefined) return false;
    const given = Buffer.from(sig, 'base64url');
    const expected = mac(body);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload?.u !== userId || typeof payload.e !== 'number') return false;
    const left = payload.e - now.getTime();
    return left > 0 && left <= STATE_TTL_MS;
  } catch {
    return false;
  }
}

// ---------- Google calls ----------

/** A short message safe to store and show: no tokens, no long opaque strings. */
export function sanitizeError(text: string): string {
  return String(text)
    .replace(/ya29\.[\w.-]+/g, '[token]')
    .replace(/1\/\/[\w.-]+/g, '[token]')
    .replace(/[A-Za-z0-9_\-./+=]{40,}/g, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ERROR_MAX);
}

/** Google's error JSON, reduced to its codes and message. The request never echoes tokens back. */
async function describeFailure(what: string, res: Response): Promise<string> {
  let detail = '';
  try {
    const body: any = await res.json();
    if (typeof body?.error === 'string') detail = [body.error, body.error_description].filter(Boolean).join(': ');
    else if (body?.error) detail = [body.error.status, body.error.message].filter(Boolean).join(': ');
  } catch {
    // not JSON
  }
  return sanitizeError(`${what} failed (HTTP ${res.status})${detail ? `: ${detail}` : ''}`);
}

function failureMessage(what: string, err: unknown): string {
  const name = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError') ? 'timed out' : 'failed';
  return `${what} ${name}`;
}

async function postToken(params: Record<string, string>, fetcher: Fetcher): Promise<Response> {
  return fetcher(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      ...params,
    }).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Trades the callback's code for a refresh token. Throws a sanitized Error. */
export async function exchangeCode(code: string, redirectUri: string, fetcher: Fetcher = fetch): Promise<{ refreshToken: string }> {
  let res: Response;
  try {
    res = await postToken({ code, redirect_uri: redirectUri, grant_type: 'authorization_code' }, fetcher);
  } catch (err) {
    throw new Error(failureMessage('Google sign-in', err));
  }
  if (!res.ok) throw new Error(await describeFailure('Google sign-in', res));
  const body: any = await res.json().catch(() => null);
  if (typeof body?.refresh_token !== 'string' || !body.refresh_token) {
    throw new Error('Google did not return a refresh token. Connect again.');
  }
  return { refreshToken: body.refresh_token };
}

type GoogleDate = { year: number; month: number; day: number };
const googleDate = (d: Date): GoogleDate => ({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
const isoDate = (d: GoogleDate) => `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;

/** The domain's Gmail spam rate for the latest day Google reports, or a sanitized error. */
export async function readSpamRate(
  refreshToken: string,
  domain: string,
  fetcher: Fetcher = fetch,
  now: Date = new Date()
): Promise<{ date: string; spamRate: number } | { error: string }> {
  try {
    const tokenRes = await postToken({ refresh_token: refreshToken, grant_type: 'refresh_token' }, fetcher);
    if (!tokenRes.ok) return { error: await describeFailure('Google token refresh', tokenRes) };
    const accessToken = ((await tokenRes.json().catch(() => null)) as any)?.access_token;
    if (typeof accessToken !== 'string' || !accessToken) return { error: 'Google token refresh returned no access token' };

    const res = await fetcher(`${API_BASE}/domains/${encodeURIComponent(domain)}/domainStats:query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        metricDefinitions: [{ name: METRIC_NAME, baseMetric: { standardMetric: 'SPAM_RATE' } }],
        timeQuery: {
          dateRanges: {
            dateRanges: [
              { start: googleDate(new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS)), end: googleDate(new Date(now.getTime() - DAY_MS)) },
            ],
          },
        },
        aggregationGranularity: 'DAILY',
        pageSize: 200,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { error: await describeFailure('Postmaster Tools', res) };

    const body: any = await res.json().catch(() => null);
    let latest: { date: string; spamRate: number } | null = null;
    for (const stat of Array.isArray(body?.domainStats) ? body.domainStats : []) {
      if (stat?.metric !== METRIC_NAME || !stat.date) continue;
      const raw = stat.value?.doubleValue ?? stat.value?.floatValue;
      const rate = typeof raw === 'string' ? Number(raw) : raw;
      if (typeof rate !== 'number' || !Number.isFinite(rate)) continue;
      const date = isoDate(stat.date);
      if (!latest || date > latest.date) latest = { date, spamRate: rate };
    }
    return latest ?? { error: `Google has no spam rate for ${domain} in the last ${LOOKBACK_DAYS} days` };
  } catch (err) {
    return { error: failureMessage('Postmaster Tools', err) };
  }
}

export function judgePostmaster(rate: number): 'block' | 'pause' | null {
  if (rate >= LIMITS.postmaster.block) return 'block';
  if (rate >= LIMITS.postmaster.pause) return 'pause';
  return null;
}

const percent = (rate: number) => `${(rate * 100).toFixed(2)}%`;

export function domainOf(email: string | null | undefined): string {
  const value = (email || '').trim().toLowerCase();
  const at = value.lastIndexOf('@');
  return at >= 0 ? value.slice(at + 1) : '';
}

/** The From domain of the instance's saved email settings. */
export async function sendingDomain(): Promise<string> {
  const setting = await db.emailSetting.findUnique({ where: { id: 'default' }, select: { fromEmail: true } });
  return domainOf(setting?.fromEmail);
}

/** Stores the connection from the OAuth callback. The refresh token is only ever stored encrypted.
 * A new connection starts unconfirmed (observe only) with no data read yet. */
export async function saveConnection(refreshToken: string, domain: string, now: Date = new Date()): Promise<void> {
  const encrypted = encryptSecret(refreshToken);
  if (!encrypted) throw new Error('Google did not return a refresh token. Connect again.');
  const data = {
    refreshToken: encrypted,
    domain,
    connectedAt: now,
    confirmedAt: null,
    lastReadAt: null,
    lastCheckedAt: null,
    lastDataDate: null,
    lastActedDate: null,
    lastSpamRate: null,
    lastError: null,
  };
  await db.postmasterConnection.upsert({ where: { id: CONNECTION_ID }, create: { id: CONNECTION_ID, ...data }, update: data });
}

/**
 * An admin confirms the rate EmailKit shows matches postmaster.google.com. Until then the check only
 * observes. Returns false when there is no connection or nothing has been read yet. The caller then
 * runs enforcePostmaster, so a figure already over a limit acts at once.
 */
export async function confirmConnection(now: Date = new Date()): Promise<boolean> {
  const confirmed = await db.postmasterConnection.updateMany({
    where: { id: CONNECTION_ID, lastSpamRate: { not: null } },
    data: { confirmedAt: now },
  });
  return confirmed.count > 0;
}

/** What the settings page may see. Never the token. */
export async function postmasterStatus() {
  const configured = postmasterConfigured();
  const row = await db.postmasterConnection.findUnique({
    where: { id: CONNECTION_ID },
    select: {
      domain: true,
      connectedAt: true,
      confirmedAt: true,
      lastReadAt: true,
      lastDataDate: true,
      lastSpamRate: true,
      lastError: true,
    },
  });
  return { configured, connected: Boolean(row), ...(row ?? {}) };
}

const utcDay = (d: Date) => d.toISOString().slice(0, 10);
const RETRY_MS = 10 * 60 * 1000;

/**
 * Judges the stored figure (lastSpamRate for lastDataDate) and enforces it, once per figure. Run by the
 * daily check and, with no Google call, on every 10-minute tick (lib/scheduling/tick.ts).
 *
 * Acts only on a confirmed connection and a figure newer than lastActedDate. lastActedDate is written
 * only after enforcement succeeded (or the figure needed no action), so a failure is retried on the
 * next call instead of the figure being lost. A stop is skipped only when a Postmaster stop was already
 * made for this figure's day or a later one (stoppedForPostmasterDate, kept after a lift); lifting any
 * other stop does not exempt it. A Postmaster stop that is still on for an earlier figure takes over the
 * new one. A pause skips only campaigns an admin resumed after a Postmaster pause for this figure's day
 * or a later one (pausedForPostmasterDate); other resumes do not exempt a campaign.
 *
 * Alerts are keyed per figure (postmaster_spam:<domain>:<date>), so each new over-limit figure emails
 * the admins. Every open postmaster_spam alert is resolved when a figure comes in under the limit, when
 * the stop is lifted, and when the last campaign paused for a Gmail figure is resumed
 * (resolvePostmasterAlertsIfClear).
 */
export async function enforcePostmaster(now: Date = new Date()): Promise<void> {
  const conn = await db.postmasterConnection.findUnique({ where: { id: CONNECTION_ID } });
  if (!conn?.confirmedAt || conn.lastSpamRate == null || !conn.lastDataDate) return;
  const date = conn.lastDataDate;
  if (conn.lastActedDate && date <= conn.lastActedDate) return;

  const acted = () => db.postmasterConnection.update({ where: { id: CONNECTION_ID }, data: { lastActedDate: date } });
  const rate = conn.lastSpamRate;
  const verdict = judgePostmaster(rate);
  // One alert per figure, so a new over-limit figure after a lift or a resume emails the admins again.
  const key = `postmaster_spam:${conn.domain}:${date}`;
  if (!verdict) {
    // The figure is back under the limit: clear the banner for every earlier figure and domain.
    await resolveAlertsOfKind('postmaster_spam');
    await acted();
    return;
  }

  const limit = verdict === 'block' ? LIMITS.postmaster.block : LIMITS.postmaster.pause;
  const reason = `${POSTMASTER_REASON_PREFIX} of ${percent(rate)} (limit ${percent(limit)})`;
  const seen = `Gmail reports a spam rate of ${percent(rate)} for ${conn.domain} on ${date}`;
  if (verdict === 'block') {
    const setting = await db.emailSetting.findUnique({ where: { id: 'default' }, select: { stoppedForPostmasterDate: true } });
    const stoppedFor = setting?.stoppedForPostmasterDate;
    if (stoppedFor && stoppedFor >= date) {
      // A Postmaster stop for this figure or a later one was already made (and may since have been
      // lifted by an admin who saw it). Nothing more to do for this figure.
      await acted();
      return;
    }
    if (await stopSending(reason, now, date)) {
      await raiseAlert('postmaster_spam', key, `${seen}. All marketing sending is stopped.`);
      await acted();
    } else if (await coverWithPostmasterStop(date)) {
      // The stop that is on is this check's own, for an earlier figure. It now covers this one too.
      await raiseAlert('postmaster_spam', key, `${seen}. All marketing sending is still stopped for the Gmail spam rate.`);
      await acted();
    } else {
      // Stopped for another reason (a bounce or complaint stop). Not marked acted: once that stop is
      // lifted, this figure stops sending on the next 10-minute tick.
      await raiseAlert('postmaster_spam', key, `${seen}. Sending is already stopped for another reason. If that stop is lifted, sending stops again for this figure.`);
    }
    return;
  }

  const paused = (await pauseSendingCampaigns(reason, now, date)) || (await postmasterPausedCount(date));
  await raiseAlert(
    'postmaster_spam',
    key,
    paused > 0 ? `${seen}. Sending campaigns are paused.` : `${seen}. No campaign was sending.`
  );
  await acted();
}

/**
 * The daily check, run from the tick during UTC hour 06. Reads Google once a day (a failed read is
 * retried at most every 10 minutes) and stores the figure for display (lastSpamRate, lastDataDate),
 * then hands it to enforcePostmaster. Outside hour 06 the tick calls enforcePostmaster on its own, so an
 * enforcement that failed or was held back by another stop is retried within 10 minutes.
 * While the connection is unconfirmed it only observes. An API error is stored in lastError and
 * changes nothing about sending.
 */
export async function runPostmasterCheck(now: Date = new Date(), fetcher: Fetcher = fetch): Promise<void> {
  if (!postmasterConfigured()) return;
  const conn = await db.postmasterConnection.findUnique({ where: { id: CONNECTION_ID } });
  if (!conn) return;

  const readToday = conn.lastReadAt && utcDay(conn.lastReadAt) === utcDay(now);
  const throttled = conn.lastCheckedAt && now.getTime() - conn.lastCheckedAt.getTime() < RETRY_MS;
  if (!readToday && !throttled) {
    const setting = await db.emailSetting.findUnique({ where: { id: 'default' }, select: { fromEmail: true } });
    const domain = domainOf(setting?.fromEmail) || conn.domain;
    const refreshToken = decryptSecret(conn.refreshToken);
    const result = refreshToken
      ? await readSpamRate(refreshToken, domain, fetcher, now)
      : { error: 'Could not read the saved Google connection. Connect again.' };

    if ('error' in result) {
      await db.postmasterConnection.update({
        where: { id: CONNECTION_ID },
        data: { lastError: sanitizeError(result.error), lastCheckedAt: now },
      });
    } else {
      await db.postmasterConnection.update({
        where: { id: CONNECTION_ID },
        data: {
          lastSpamRate: result.spamRate,
          lastDataDate: result.date,
          lastReadAt: now,
          lastCheckedAt: now,
          lastError: null,
          domain,
        },
      });
    }
  }
  await enforcePostmaster(now);
}
