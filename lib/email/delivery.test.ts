import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ emailSetting: { findUnique: vi.fn() }, emailLog: { create: vi.fn() } }));
vi.mock('@/lib/db', () => ({ db: store }));
vi.mock('@/lib/crypto/vault', () => ({ decryptSecret: (v: string) => v }));
const sendMail = vi.fn();
const smtpOptions = vi.fn();
vi.mock('nodemailer', () => ({
  default: {
    createTransport: (options: unknown) => {
      smtpOptions(options);
      return { sendMail: (...a: unknown[]) => sendMail(...a) };
    },
  },
}));

import { createTransport, sendEmail } from './delivery';

const envelope = { to: 'reader@example.com', subject: 's', html: '<p>h</p>' };
const settings = (provider: string): any => ({
  provider,
  fromName: 'A',
  fromEmail: 'a@example.com',
  resendApiKey: 'k',
  brevoApiKey: 'k',
  sendgridApiKey: 'k',
  smtpHost: 'smtp.example.com',
  smtpPort: 587,
});
const send = (provider: string) => createTransport(settings(provider)).send(envelope);
const reply = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })));

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  sendMail.mockReset();
});

describe('retryable on the HTTP providers', () => {
  it.each(['RESEND', 'BREVO'])('%s 429 is retryable, 500 is final', async (provider) => {
    reply(429, { message: 'Too many requests' });
    expect(await send(provider)).toMatchObject({ ok: false, status: 429, retryable: true });
    reply(500, { message: 'Internal error' });
    expect(await send(provider)).toMatchObject({ ok: false, status: 500, retryable: false });
  });

  it('SENDGRID 429 is retryable, 500 is final', async () => {
    reply(429, 'rate limit');
    expect(await send('SENDGRID')).toMatchObject({ ok: false, status: 429, retryable: true });
    reply(500, 'oops');
    expect(await send('SENDGRID')).toMatchObject({ ok: false, status: 500, retryable: false });
  });

  it('a 5xx saying "throttled" is final', async () => {
    reply(503, { message: 'upstream throttled' });
    expect(await send('RESEND')).toMatchObject({ retryable: false });
  });

  it('a 4xx saying "rate exceeded" is retryable', async () => {
    reply(400, { message: 'Maximum sending rate exceeded' });
    expect(await send('RESEND')).toMatchObject({ retryable: true });
  });

  it('a refused connection (TypeError with cause.code) is retryable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); }));
    expect(await send('RESEND')).toMatchObject({ ok: false, retryable: true });
  });

  it('a timeout is final', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ETIMEDOUT' } }); }));
    expect(await send('RESEND')).toMatchObject({ ok: false, retryable: false });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('The operation timed out'); }));
    expect(await send('BREVO')).toMatchObject({ ok: false, retryable: false });
  });
});

describe('send timeouts', () => {
  const timeout = () => new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  const sesSettings = { ...settings('SES'), sesAccessKeyId: 'AKIAEXAMPLE', sesSecretAccessKey: 'secret', sesRegion: 'us-east-1' };

  it.each(['RESEND', 'BREVO', 'SENDGRID'])('%s fetch gives up after 30 s', async (provider) => {
    const fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return new Response('{}', { status: 200 });
    });
    vi.stubGlobal('fetch', fetch);
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    await send(provider);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(timeoutSpy).toHaveBeenCalledWith(30_000);
  });

  it('SES fetch gives up after 30 s', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ MessageId: 'm' }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    expect(await createTransport(sesSettings).send(envelope)).toMatchObject({ ok: true });
    expect(timeoutSpy).toHaveBeenCalledWith(30_000);
  });

  it.each(['RESEND', 'BREVO', 'SENDGRID', 'SES'])('%s timeout is final, never retried', async (provider) => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw timeout(); }));
    const transport = createTransport(provider === 'SES' ? sesSettings : settings(provider));
    expect(await transport.send(envelope)).toMatchObject({ ok: false, retryable: false });
  });

  it('SMTP gives up on a silent connection after 30 s', async () => {
    createTransport(settings('SMTP'));
    expect(smtpOptions).toHaveBeenCalledWith(
      expect.objectContaining({ connectionTimeout: 30_000, greetingTimeout: 30_000, socketTimeout: 30_000 })
    );
  });
});

describe('retryable on SMTP', () => {
  it('a 421 reply saying "throttled" is retryable', async () => {
    sendMail.mockRejectedValue(Object.assign(new Error('421 Too many connections, throttled'), { responseCode: 421 }));
    expect(await send('SMTP')).toMatchObject({ ok: false, retryable: true });
  });

  it('the same message with no responseCode is final', async () => {
    sendMail.mockRejectedValue(new Error('421 Too many connections, throttled'));
    expect(await send('SMTP')).toMatchObject({ ok: false, retryable: false });
  });

  it('a 5xx reply saying "throttled" is final', async () => {
    sendMail.mockRejectedValue(Object.assign(new Error('554 throttled'), { responseCode: 554 }));
    expect(await send('SMTP')).toMatchObject({ retryable: false });
  });

  it('ECONNREFUSED is retryable, ETIMEDOUT and a bare timeout are final', async () => {
    sendMail.mockRejectedValue(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }));
    expect(await send('SMTP')).toMatchObject({ retryable: true });
    sendMail.mockRejectedValue(Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }));
    expect(await send('SMTP')).toMatchObject({ retryable: false });
    sendMail.mockRejectedValue(new Error('Connection timeout'));
    expect(await send('SMTP')).toMatchObject({ retryable: false });
  });
});

describe('sendEmail log', () => {
  it('records the origin and the provider message id', async () => {
    store.emailSetting.findUnique.mockResolvedValue(settings('RESEND'));
    reply(200, { id: 'm-1' });
    await sendEmail({ ...envelope, origin: 'OPT_IN', originId: 'f1' });
    expect(store.emailLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ toEmail: 'reader@example.com', status: 'SENT', messageId: 'm-1', origin: 'OPT_IN', originId: 'f1' }),
    });
  });
});

describe('notSent: the provider definitely did not take the email', () => {
  it.each(['RESEND', 'BREVO', 'SENDGRID'])('%s: a 4xx is not sent, a 5xx is unknown', async (provider) => {
    reply(401, { message: 'Bad key' });
    expect(await send(provider)).toMatchObject({ ok: false, notSent: true });
    reply(500, { message: 'oops' });
    expect((await send(provider)).notSent).toBeFalsy();
  });

  it.each(['RESEND', 'BREVO', 'SENDGRID', 'SES', 'SMTP'])('%s: missing configuration is not sent', async (provider) => {
    expect(await createTransport({ provider } as any).send(envelope)).toMatchObject({ ok: false, notSent: true });
  });

  it('SMTP: a rejection reply is not sent, a timeout is unknown', async () => {
    sendMail.mockRejectedValueOnce(Object.assign(new Error('535 bad login'), { responseCode: 535 }));
    expect(await send('SMTP')).toMatchObject({ ok: false, notSent: true });
    sendMail.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }));
    expect((await send('SMTP')).notSent).toBeFalsy();
  });
});
