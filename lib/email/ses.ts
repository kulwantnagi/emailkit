import { AwsClient } from 'aws4fetch';
import { isRetryableSendError } from '@/lib/deliverability/transient';

/**
 * Amazon SES adapter (SES API v2, SendEmail).
 * Signed with SigV4 over fetch, so it runs on Cloudflare Workers without the AWS SDK.
 */

export interface SesCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  configurationSet?: string | null;
}

export interface SesMessage {
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  headers?: Record<string, string>;
}

export interface SesResult {
  ok: boolean;
  messageId?: string;
  error?: string;
  /** HTTP status of SES's reply, when there was one. */
  status?: number;
  /** SES error type from x-amzn-errortype, e.g. Throttling. */
  errorType?: string;
  /** True only when SES throttled us: the email was not accepted, so it may be tried again. */
  retryable?: boolean;
}

/**
 * How long one provider send may take. A send that hangs must not outlive the campaign lock (5 min).
 * Its outcome is unknown, so a timeout is final: the send is never repeated (lib/deliverability/transient.ts).
 */
export const SEND_TIMEOUT_MS = 30_000;

// e.g. us-east-1, ap-south-1, us-gov-west-1. The region becomes part of the hostname.
const REGION_PATTERN = /^[a-z]{2}(-[a-z]+)+-\d$/;

export function isValidSesRegion(region: string): boolean {
  return REGION_PATTERN.test(region);
}

/** SES wants a non-ASCII display name as a MIME encoded-word. */
export function formatSesFrom(name: string, email: string): string {
  if (!name) return email;
  if (/^[\x20-\x7e]*$/.test(name)) {
    return `"${name.replace(/(["\\])/g, '\\$1')}" <${email}>`;
  }
  const bytes = new TextEncoder().encode(name);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `=?UTF-8?B?${btoa(binary)}?= <${email}>`;
}

export function buildSesBody(message: SesMessage, configurationSet?: string | null) {
  // SES writes its own Feedback-ID on every message and only lets a caller add fields to it through the
  // ses:feedback-id-a/-b message tags, so ours is left off rather than sent beside or under theirs.
  // https://aws.amazon.com/about-aws/whats-new/2024/06/amazon-ses-custom-values-feedback-header/
  const headers = Object.entries(message.headers ?? {}).filter(([name]) => name.toLowerCase() !== 'feedback-id');
  return {
    FromEmailAddress: formatSesFrom(message.fromName, message.fromEmail),
    Destination: { ToAddresses: [message.to] },
    ...(message.replyTo ? { ReplyToAddresses: [message.replyTo] } : {}),
    Content: {
      Simple: {
        Subject: { Data: message.subject, Charset: 'UTF-8' },
        Body: {
          Html: { Data: message.html, Charset: 'UTF-8' },
          ...(message.text ? { Text: { Data: message.text, Charset: 'UTF-8' } } : {}),
        },
        ...(headers.length > 0
          ? { Headers: headers.map(([Name, Value]) => ({ Name, Value })) }
          : {}),
      },
    },
    ...(configurationSet ? { ConfigurationSetName: configurationSet } : {}),
  };
}

export async function sendViaSes(
  credentials: SesCredentials,
  message: SesMessage,
  fetcher: (request: Request) => Promise<Response> = (request) => fetch(request)
): Promise<SesResult> {
  const region = credentials.region.trim().toLowerCase();
  if (!isValidSesRegion(region)) {
    return { ok: false, error: `"${credentials.region}" is not a valid AWS region (expected e.g. us-east-1).` };
  }

  const aws = new AwsClient({
    accessKeyId: credentials.accessKeyId.trim(),
    secretAccessKey: credentials.secretAccessKey.trim(),
    region,
    service: 'ses',
    retries: 0,
  });

  const request = await aws.sign(`https://email.${region}.amazonaws.com/v2/email/outbound-emails`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildSesBody(message, credentials.configurationSet)),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });

  const res = await fetcher(request);
  const raw = await res.text();
  let data: any = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    // Non-JSON error body (e.g. a proxy error page); fall through with the raw text
  }

  if (!res.ok) {
    const type = (res.headers.get('x-amzn-errortype') || '').split(':')[0];
    const detail = data.message || data.Message || raw.slice(0, 300) || `HTTP ${res.status}`;
    return {
      ok: false,
      error: type ? `Amazon SES ${type}: ${detail}` : `Amazon SES: ${detail}`,
      status: res.status,
      errorType: type || undefined,
      retryable: isRetryableSendError({ status: res.status, type, message: detail }),
    };
  }

  return { ok: true, messageId: data.MessageId };
}
