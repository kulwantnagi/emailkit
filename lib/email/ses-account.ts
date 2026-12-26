import { AwsClient } from 'aws4fetch';
import { isValidSesRegion, type SesCredentials } from '@/lib/email/ses';

/** What Amazon SES says about this account's sending limits and standing (SES API v2, GetAccount). */
export interface SesAccount {
  /** Emails per second. */
  maxSendRate: number;
  /** Emails per 24 hours; -1 means unlimited. */
  max24HourSend: number;
  sentLast24Hours: number;
  productionAccess: boolean;
  enforcementStatus: string;
  sendingEnabled: boolean;
}

type Fetcher = (request: Request) => Promise<Response>;

/** A signed GET against the SES API v2; any failure comes back as { error }, never thrown. */
async function sesGet(
  credentials: SesCredentials,
  path: string,
  fetcher: Fetcher,
  timeoutMs: number
): Promise<{ data: any } | { error: string }> {
  const region = (credentials.region || '').trim().toLowerCase();
  if (!isValidSesRegion(region)) {
    return { error: `"${credentials.region}" is not a valid AWS region (expected e.g. us-east-1).` };
  }
  if (!credentials.accessKeyId?.trim() || !credentials.secretAccessKey?.trim()) {
    return { error: 'Amazon SES access keys are not set.' };
  }

  try {
    const aws = new AwsClient({
      accessKeyId: credentials.accessKeyId.trim(),
      secretAccessKey: credentials.secretAccessKey.trim(),
      region,
      service: 'ses',
      retries: 0,
    });
    const request = await aws.sign(`https://email.${region}.amazonaws.com/v2/email/${path}`, {
      method: 'GET',
      // A hanging SES endpoint must not stall the tick or a send request; a timeout is just an error.
      signal: AbortSignal.timeout(timeoutMs),
    });
    const res = await fetcher(request);
    const raw = await res.text();
    let data: any = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      // not JSON (e.g. a proxy error page); report the raw text below
    }

    if (!res.ok) {
      const type = (res.headers.get('x-amzn-errortype') || '').split(':')[0];
      const detail = data.message || data.Message || raw.slice(0, 300) || `HTTP ${res.status}`;
      return { error: type ? `Amazon SES ${type}: ${detail}` : `Amazon SES: ${detail}` };
    }
    return { data };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Could not reach Amazon SES.' };
  }
}

/** Reads the account limits. Needs ses:GetAccount; any failure comes back as { error }, never thrown. */
export async function getSesAccount(
  credentials: SesCredentials,
  fetcher: Fetcher = (request) => fetch(request),
  timeoutMs = 5000
): Promise<SesAccount | { error: string }> {
  const reply = await sesGet(credentials, 'account', fetcher, timeoutMs);
  if ('error' in reply) return reply;
  const { data } = reply;

  const quota = data?.SendQuota;
  const finite = (v: unknown) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  if (!quota || !finite(quota.MaxSendRate) || !finite(quota.Max24HourSend) || !finite(quota.SentLast24Hours)) {
    return { error: 'Amazon SES did not return the full send quota.' };
  }
  return {
    maxSendRate: Number(quota.MaxSendRate),
    max24HourSend: Number(quota.Max24HourSend),
    sentLast24Hours: Number(quota.SentLast24Hours),
    productionAccess: Boolean(data.ProductionAccessEnabled),
    enforcementStatus: String(data.EnforcementStatus ?? ''),
    sendingEnabled: data.SendingEnabled !== false,
  };
}

const DKIM_STATUSES = ['SUCCESS', 'PENDING', 'FAILED', 'TEMPORARY_FAILURE', 'NOT_STARTED'] as const;

/** What Amazon SES says about one sending identity (SES API v2, GetEmailIdentity). */
export interface SesIdentity {
  verified: boolean;
  dkim: (typeof DKIM_STATUSES)[number];
  /** False when DKIM signing is switched off for the identity. */
  dkimSigning: boolean;
  /** Null when no custom MAIL FROM domain is set. */
  mailFromDomain: string | null;
  mailFromStatus: string | null;
}

/** Reads a domain identity. Needs ses:GetEmailIdentity; any failure comes back as { error }, never thrown. */
export async function getSesIdentity(
  credentials: SesCredentials,
  domain: string,
  fetcher: Fetcher = (request) => fetch(request),
  timeoutMs = 5000
): Promise<SesIdentity | { error: string }> {
  const reply = await sesGet(credentials, `identities/${encodeURIComponent(domain)}`, fetcher, timeoutMs);
  if ('error' in reply) return reply;
  const { data } = reply;

  const dkim = DKIM_STATUSES.find((status) => status === data?.DkimAttributes?.Status);
  if (!dkim) return { error: 'Amazon SES did not return the DKIM status.' };
  return {
    verified: data.VerifiedForSendingStatus === true,
    dkim,
    dkimSigning: data.DkimAttributes.SigningEnabled !== false,
    mailFromDomain: data.MailFromAttributes?.MailFromDomain || null,
    mailFromStatus: data.MailFromAttributes?.MailFromDomainStatus || null,
  };
}
