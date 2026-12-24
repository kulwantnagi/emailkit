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

/** Reads the account limits. Needs ses:GetAccount; any failure comes back as { error }, never thrown. */
export async function getSesAccount(
  credentials: SesCredentials,
  fetcher: (request: Request) => Promise<Response> = (request) => fetch(request)
): Promise<SesAccount | { error: string }> {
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
    const request = await aws.sign(`https://email.${region}.amazonaws.com/v2/email/account`, { method: 'GET' });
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

    const quota = data.SendQuota;
    if (!quota || !Number.isFinite(Number(quota.MaxSendRate))) {
      return { error: 'Amazon SES did not return the send quota.' };
    }
    return {
      maxSendRate: Number(quota.MaxSendRate),
      max24HourSend: Number(quota.Max24HourSend),
      sentLast24Hours: Number(quota.SentLast24Hours) || 0,
      productionAccess: Boolean(data.ProductionAccessEnabled),
      enforcementStatus: String(data.EnforcementStatus ?? ''),
      sendingEnabled: data.SendingEnabled !== false,
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Could not reach Amazon SES.' };
  }
}
