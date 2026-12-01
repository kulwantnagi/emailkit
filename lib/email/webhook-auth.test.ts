import { createHmac, createSign, generateKeyPairSync } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isSnsCertUrl,
  presentedToken,
  snsStringToSign,
  tokenMatches,
  verifySnsSignature,
  verifySvixSignature,
} from './webhook-auth';

describe('shared token', () => {
  it('is read from the Authorization header first, then the address', () => {
    const url = new URL('https://mail.test/api/webhooks/brevo?token=from-url');
    expect(presentedToken(new Headers({ authorization: 'Bearer from-header' }), url)).toBe('from-header');
    expect(presentedToken(new Headers({ authorization: 'from-header' }), url)).toBe('from-header');
    expect(presentedToken(new Headers(), url)).toBe('from-url');
    expect(tokenMatches('abc', 'abc')).toBe(true);
    expect(tokenMatches('abc', 'abd')).toBe(false);
    expect(tokenMatches('', '')).toBe(false);
  });
});

describe('verifySvixSignature', () => {
  const key = Buffer.from('super-secret-signing-key');
  const secret = `whsec_${key.toString('base64')}`;
  const now = new Date('2026-06-01T12:00:00Z');
  const timestamp = String(Math.floor(now.getTime() / 1000));
  const body = '{"type":"email.bounced"}';
  const sign = (id: string, ts: string, text: string) =>
    createHmac('sha256', key).update(`${id}.${ts}.${text}`).digest('base64');
  const good = { secret, id: 'msg_1', timestamp, signatures: `v1,${sign('msg_1', timestamp, body)}`, body, now };

  it('accepts a correctly signed, recent delivery', () => {
    expect(verifySvixSignature(good)).toBe(true);
    expect(verifySvixSignature({ ...good, signatures: `v1,bogus ${good.signatures}` })).toBe(true);
  });

  it('rejects a changed body, a wrong secret, a missing header and an old delivery', () => {
    expect(verifySvixSignature({ ...good, body: '{"type":"email.bounced","x":1}' })).toBe(false);
    expect(verifySvixSignature({ ...good, secret: 'whsec_' + Buffer.from('other').toString('base64') })).toBe(false);
    expect(verifySvixSignature({ ...good, signatures: null })).toBe(false);
    expect(verifySvixSignature({ ...good, id: null })).toBe(false);
    const old = String(Number(timestamp) - 600);
    expect(verifySvixSignature({ ...good, timestamp: old, signatures: `v1,${sign('msg_1', old, body)}` })).toBe(false);
  });
});

describe('Amazon SNS signatures', () => {
  it('only trusts certificate addresses on Amazon SNS', () => {
    expect(isSnsCertUrl('https://sns.us-east-1.amazonaws.com/SimpleNotificationService-abc.pem')).toBe(true);
    expect(isSnsCertUrl('https://sns.us-east-1.amazonaws.com.evil.example/x.pem')).toBe(false);
    expect(isSnsCertUrl('http://sns.us-east-1.amazonaws.com/x.pem')).toBe(false);
    expect(isSnsCertUrl('https://sns.us-east-1.amazonaws.com/x.txt')).toBe(false);
  });

  it('builds the signed text per message type', () => {
    expect(
      snsStringToSign({ Type: 'Notification', Message: 'm', MessageId: 'i', Timestamp: 't', TopicArn: 'a' })
    ).toBe('Message\nm\nMessageId\ni\nTimestamp\nt\nTopicArn\na\nType\nNotification\n');
    expect(snsStringToSign({ Type: 'Notification', Message: 'm' })).toBeNull();
    expect(snsStringToSign({ Type: 'Other' })).toBeNull();
  });

  it('verifies a message against the certificate and rejects a tampered one', async () => {
    // A throwaway self-signed certificate stands in for Amazon's.
    const dir = mkdtempSync(join(tmpdir(), 'sns-test-'));
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    writeFileSync(join(dir, 'key.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }));
    execFileSync('openssl', ['req', '-new', '-x509', '-key', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem'), '-days', '1', '-subj', '/CN=sns-test'], { stdio: 'ignore' });
    const certificate = readFileSync(join(dir, 'cert.pem'), 'utf8');

    const message: Record<string, unknown> = {
      Type: 'Notification',
      Message: '{"notificationType":"Bounce"}',
      MessageId: 'id-1',
      Timestamp: '2026-06-01T12:00:00.000Z',
      TopicArn: 'arn:aws:sns:us-east-1:1:topic',
      SignatureVersion: '2',
      SigningCertURL: 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-test.pem',
    };
    message.Signature = createSign('RSA-SHA256').update(snsStringToSign(message)!).sign(privateKey, 'base64');

    const getCertificate = async () => certificate;
    expect(await verifySnsSignature(message, getCertificate)).toBe(true);
    expect(await verifySnsSignature({ ...message, Message: '{"notificationType":"Complaint"}' }, getCertificate)).toBe(false);
    expect(await verifySnsSignature({ ...message, SigningCertURL: 'https://evil.example/x.pem' }, getCertificate)).toBe(false);
    expect(await verifySnsSignature({ ...message, Signature: undefined }, getCertificate)).toBe(false);
  });
});
