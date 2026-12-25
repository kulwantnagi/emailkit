import { describe, it, expect } from 'vitest';
import { buildSesBody, formatSesFrom, isValidSesRegion, sendViaSes, type SesMessage } from './ses';

const credentials = {
  accessKeyId: 'AKIAEXAMPLEKEY000000',
  secretAccessKey: 'example-secret-key',
  region: 'ap-south-1',
};

const message: SesMessage = {
  fromName: 'Acme Studio',
  fromEmail: 'news@example.com',
  to: 'reader@example.com',
  subject: 'Hello',
  html: '<p>Hi</p>',
  text: 'Hi',
  replyTo: 'reply@example.com',
};

describe('formatSesFrom', () => {
  it('quotes a plain display name', () => {
    expect(formatSesFrom('Acme Studio', 'a@example.com')).toBe('"Acme Studio" <a@example.com>');
  });

  it('escapes quotes in the display name', () => {
    expect(formatSesFrom('The "Best" Team', 'a@example.com')).toBe('"The \\"Best\\" Team" <a@example.com>');
  });

  it('encodes a non-ASCII display name as a MIME word', () => {
    expect(formatSesFrom('Zoë', 'a@example.com')).toBe('=?UTF-8?B?Wm/Dqw==?= <a@example.com>');
  });

  it('falls back to the bare address without a name', () => {
    expect(formatSesFrom('', 'a@example.com')).toBe('a@example.com');
  });
});

describe('isValidSesRegion', () => {
  it('accepts real region names and rejects anything else', () => {
    expect(isValidSesRegion('us-east-1')).toBe(true);
    expect(isValidSesRegion('us-gov-west-1')).toBe(true);
    expect(isValidSesRegion('evil.example.com/')).toBe(false);
    expect(isValidSesRegion('')).toBe(false);
  });
});

describe('buildSesBody', () => {
  it('leaves out optional parts that are not set', () => {
    const body = buildSesBody({ ...message, text: undefined, replyTo: undefined });
    expect(body).not.toHaveProperty('ReplyToAddresses');
    expect(body).not.toHaveProperty('ConfigurationSetName');
    expect(body.Content.Simple.Body).not.toHaveProperty('Text');
  });

  it('includes the configuration set when given', () => {
    expect(buildSesBody(message, 'tracking')).toMatchObject({ ConfigurationSetName: 'tracking' });
  });
});

describe('sendViaSes', () => {
  it('sends a signed request to the regional SES v2 endpoint', async () => {
    let seen: Request | undefined;
    const result = await sendViaSes(credentials, message, async (request) => {
      seen = request;
      return new Response(JSON.stringify({ MessageId: 'ses-123' }), { status: 200 });
    });

    expect(result).toEqual({ ok: true, messageId: 'ses-123' });
    expect(seen!.url).toBe('https://email.ap-south-1.amazonaws.com/v2/email/outbound-emails');
    expect(seen!.method).toBe('POST');
    expect(seen!.headers.get('authorization')).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLEKEY000000\/\d{8}\/ap-south-1\/ses\/aws4_request/
    );
    expect(await seen!.json()).toMatchObject({
      FromEmailAddress: '"Acme Studio" <news@example.com>',
      Destination: { ToAddresses: ['reader@example.com'] },
      ReplyToAddresses: ['reply@example.com'],
    });
  });

  it('reports the SES error type and message', async () => {
    const result = await sendViaSes(credentials, message, async () =>
      new Response(JSON.stringify({ message: 'Email address is not verified.' }), {
        status: 400,
        headers: { 'x-amzn-errortype': 'MessageRejected:http://internal.amazon.com/' },
      })
    );
    expect(result).toEqual({
      ok: false,
      error: 'Amazon SES MessageRejected: Email address is not verified.',
      status: 400,
      errorType: 'MessageRejected',
      retryable: false,
    });
  });

  it('a 429 response gives retryable', async () => {
    const result = await sendViaSes(credentials, message, async () =>
      new Response(JSON.stringify({ message: 'Too many requests' }), { status: 429 })
    );
    expect(result).toMatchObject({ ok: false, status: 429, retryable: true });
  });

  it('a Throttling error type is retryable, a 500 is not', async () => {
    const throttled = await sendViaSes(credentials, message, async () =>
      new Response('{}', { status: 400, headers: { 'x-amzn-errortype': 'Throttling:http://x/' } })
    );
    expect(throttled).toMatchObject({ retryable: true, errorType: 'Throttling' });
    const broken = await sendViaSes(credentials, message, async () => new Response('{}', { status: 500 }));
    expect(broken).toMatchObject({ ok: false, status: 500, retryable: false });
  });

  it('refuses an invalid region without calling out', async () => {
    let called = false;
    const result = await sendViaSes({ ...credentials, region: 'evil.example.com/' }, message, async () => {
      called = true;
      return new Response('{}');
    });
    expect(called).toBe(false);
    expect(result.ok).toBe(false);
  });
});

describe('buildSesBody Feedback-ID', () => {
  it('drops Feedback-ID, which SES sets itself, and keeps List-Id', () => {
    const body = buildSesBody({
      ...message,
      headers: { 'Feedback-ID': 'a:b:c:emailkit', 'List-Id': '<newsletter.x>' },
    });
    expect((body.Content.Simple as { Headers?: unknown }).Headers).toEqual([{ Name: 'List-Id', Value: '<newsletter.x>' }]);
  });
});
