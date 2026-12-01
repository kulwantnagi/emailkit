import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const resendSecret = vi.fn<() => string | null>(() => null);
const snsSigned = vi.fn(async () => true);

vi.mock('@/lib/db', () => ({
  db: { emailSetting: { findUnique: vi.fn(async () => ({ resendWebhookSecret: resendSecret() })) } },
}));
vi.mock('@/lib/email/bounces', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email/bounces')>()),
  recordDeliveryProblem: vi.fn(async () => {}),
}));
vi.mock('@/lib/email/webhook-auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/email/webhook-auth')>()),
  verifySnsSignature: () => snsSigned(),
}));

import { POST } from './route';
import { recordDeliveryProblem } from '@/lib/email/bounces';
import { webhookToken } from '@/lib/email/links';

const call = (provider: string, body: unknown, opts: { token?: string; headers?: Record<string, string> } = {}) =>
  POST(
    new NextRequest(`https://mail.test/api/webhooks/${provider}${opts.token ? `?token=${opts.token}` : ''}`, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: opts.headers,
    }),
    { params: Promise.resolve({ provider }) }
  );

describe('POST /api/webhooks/[provider]', () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = 'test-secret-for-webhooks';
    vi.mocked(recordDeliveryProblem).mockClear();
    resendSecret.mockReturnValue(null);
    snsSigned.mockResolvedValue(true);
  });

  it('rejects Brevo calls without the right token', async () => {
    expect((await call('brevo', { event: 'hard_bounce', email: 'a@x.co' })).status).toBe(401);
    expect((await call('brevo', { event: 'hard_bounce', email: 'a@x.co' }, { token: 'wrong-token-value-0000a' })).status).toBe(401);
    expect(recordDeliveryProblem).not.toHaveBeenCalled();
  });

  it('records a Brevo hard bounce when the token comes in the Authorization header', async () => {
    const res = await call(
      'brevo',
      { event: 'hard_bounce', email: 'A@x.co', reason: 'gone' },
      { headers: { authorization: `Bearer ${webhookToken()}` } }
    );
    expect(await res.json()).toEqual({ success: true, recorded: 1 });
    expect(recordDeliveryProblem).toHaveBeenCalledWith({ email: 'a@x.co', kind: 'hard_bounce', reason: 'gone', messageId: undefined });
    // The older form, with the token in the address, still works.
    expect((await call('brevo', { event: 'spam', email: 'b@x.co' }, { token: webhookToken() })).status).toBe(200);
  });

  it('accepts Resend calls only with a valid signature for the saved secret', async () => {
    const body = JSON.stringify({ type: 'email.bounced', data: { to: ['a@x.co'] } });
    // No secret saved: refused even with the token.
    expect((await call('resend', body, { token: webhookToken() })).status).toBe(401);

    const key = Buffer.from('resend-signing-key');
    resendSecret.mockReturnValue(`whsec_${key.toString('base64')}`);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac('sha256', key).update(`msg_1.${timestamp}.${body}`).digest('base64');
    const headers = { 'svix-id': 'msg_1', 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` };

    expect((await call('resend', body, { headers })).status).toBe(200);
    expect(recordDeliveryProblem).toHaveBeenCalledTimes(1);
    expect((await call('resend', body.replace('a@x.co', 'victim@x.co'), { headers })).status).toBe(401);
    expect((await call('resend', body, { token: webhookToken() })).status).toBe(401);
    expect(recordDeliveryProblem).toHaveBeenCalledTimes(1);
  });

  it('records an SES complaint only when the token matches and Amazon signed the message', async () => {
    const message = JSON.stringify({
      notificationType: 'Complaint',
      complaint: { complainedRecipients: [{ emailAddress: 'a@x.co' }] },
    });
    const body = { Type: 'Notification', Message: message };

    expect((await call('ses', body)).status).toBe(401);
    snsSigned.mockResolvedValue(false);
    expect((await call('ses', body, { token: webhookToken() })).status).toBe(401);
    expect(recordDeliveryProblem).not.toHaveBeenCalled();

    snsSigned.mockResolvedValue(true);
    const res = await call('ses', body, { token: webhookToken() });
    expect((await res.json()).recorded).toBe(1);
    expect(vi.mocked(recordDeliveryProblem).mock.calls[0][0]).toMatchObject({ email: 'a@x.co', kind: 'complaint' });
  });

  it('will not fetch an SNS confirmation address that is not Amazon', async () => {
    const res = await call('ses', { Type: 'SubscriptionConfirmation', SubscribeURL: 'https://169.254.169.254/' }, { token: webhookToken() });
    expect(res.status).toBe(400);
  });

  it('answers 400 for unreadable bodies and 404 for unknown providers', async () => {
    expect((await call('brevo', 'not json', { token: webhookToken() })).status).toBe(400);
    expect((await call('mailchimp', {}, { token: webhookToken() })).status).toBe(404);
  });
});
