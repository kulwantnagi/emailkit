import { X509Certificate, createHmac, timingSafeEqual, verify as verifySignature } from 'node:crypto';

/**
 * Proof that a delivery-event webhook really comes from the email provider.
 * Each provider gets the strongest method it supports:
 *   Resend  signs every call (Svix scheme): verified with the endpoint's signing secret.
 *   Amazon  SNS signs every message with a certificate: verified, on top of the token.
 *   Brevo   does not sign, but can send a token in a header instead of in the address.
 */

const safeEqual = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/** The shared token, from the Authorization header (preferred) or the address. */
export function presentedToken(headers: Headers, url: URL): string {
  const header = (headers.get('authorization') || '').trim();
  if (header) return header.replace(/^Bearer\s+/i, '').trim();
  return url.searchParams.get('token') || '';
}

export function tokenMatches(presented: string, expected: string): boolean {
  return Boolean(presented) && Boolean(expected) && safeEqual(presented, expected);
}

const SVIX_TOLERANCE_SECONDS = 5 * 60;

/**
 * Resend (Svix) signature: HMAC-SHA256 of "id.timestamp.body" with the base64 part of
 * the "whsec_…" secret. The header may list several signatures while a secret is being
 * rotated; any one matching is enough. Old deliveries are refused to stop replays.
 */
export function verifySvixSignature(input: {
  secret: string;
  id: string | null;
  timestamp: string | null;
  signatures: string | null;
  body: string;
  now?: Date;
}): boolean {
  const { secret, id, timestamp, signatures, body } = input;
  if (!secret || !id || !timestamp || !signatures) return false;

  const sentAt = Number(timestamp);
  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1000);
  if (!Number.isFinite(sentAt) || Math.abs(nowSeconds - sentAt) > SVIX_TOLERANCE_SECONDS) return false;

  let key: Buffer;
  try {
    key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  } catch {
    return false;
  }
  if (key.length === 0) return false;

  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  return signatures
    .split(' ')
    .map((part) => part.split(','))
    .some(([version, value]) => version === 'v1' && Boolean(value) && safeEqual(value, expected));
}

/** Only certificates served by Amazon SNS itself are ever fetched. */
export function isSnsCertUrl(value: unknown): boolean {
  try {
    const url = new URL(String(value));
    return (
      url.protocol === 'https:' &&
      /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/.test(url.hostname) &&
      url.pathname.endsWith('.pem')
    );
  } catch {
    return false;
  }
}

/** The exact text Amazon signs, which depends on the message type. */
export function snsStringToSign(message: Record<string, unknown>): string | null {
  const type = message.Type;
  const keys =
    type === 'Notification'
      ? ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type']
      : type === 'SubscriptionConfirmation' || type === 'UnsubscribeConfirmation'
        ? ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type']
        : null;
  if (!keys) return null;

  let text = '';
  for (const key of keys) {
    const value = message[key];
    if (value === undefined || value === null) {
      if (key === 'Subject') continue; // the only optional field
      return null;
    }
    text += `${key}\n${String(value)}\n`;
  }
  return text;
}

export type FetchCertificate = (url: string) => Promise<string>;

const fetchCertificate: FetchCertificate = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Certificate download failed (${res.status})`);
  return res.text();
};

/** Verifies an SNS message against Amazon's signing certificate. */
export async function verifySnsSignature(
  message: Record<string, unknown>,
  getCertificate: FetchCertificate = fetchCertificate
): Promise<boolean> {
  try {
    const text = snsStringToSign(message);
    if (!text || typeof message.Signature !== 'string' || !isSnsCertUrl(message.SigningCertURL)) return false;

    const algorithm = String(message.SignatureVersion) === '2' ? 'RSA-SHA256' : 'RSA-SHA1';
    const certificate = new X509Certificate(await getCertificate(String(message.SigningCertURL)));
    return verifySignature(algorithm, Buffer.from(text), certificate.publicKey, Buffer.from(message.Signature, 'base64'));
  } catch (error) {
    console.error('SNS signature check failed:', error);
    return false;
  }
}
