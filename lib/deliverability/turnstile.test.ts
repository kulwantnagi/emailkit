import { describe, expect, it, vi } from 'vitest';
import { verifyTurnstile } from './turnstile';

const reply = (body: string, status = 200) => vi.fn(async (..._args: any[]) => new Response(body, { status }));

describe('verifyTurnstile', () => {
  it('posts the secret, token and address to siteverify and passes on success', async () => {
    const fetcher = reply('{"success":true}');
    await expect(verifyTurnstile('tok', '203.0.113.5', 'sek', fetcher)).resolves.toBe('pass');
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(init.method).toBe('POST');
    expect(Object.fromEntries(init.body)).toEqual({ secret: 'sek', response: 'tok', remoteip: '203.0.113.5' });
  });

  it('fails a refused token, and a missing or oversized one without asking', async () => {
    await expect(verifyTurnstile('tok', null, 'sek', reply('{"success":false,"error-codes":["invalid-input-response"]}'))).resolves.toBe('fail');
    const fetcher = reply('{"success":true}');
    await expect(verifyTurnstile(null, null, 'sek', fetcher)).resolves.toBe('fail');
    await expect(verifyTurnstile('x'.repeat(2049), null, 'sek', fetcher)).resolves.toBe('fail');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('is an error when siteverify is unreachable, not JSON, a server error, or our secret is wrong', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = vi.fn(async () => {
      throw new Error('timeout');
    });
    await expect(verifyTurnstile('tok', null, 'sek', down)).resolves.toBe('error');
    await expect(verifyTurnstile('tok', null, 'sek', reply('<html>'))).resolves.toBe('error');
    await expect(verifyTurnstile('tok', null, 'sek', reply('{}', 502))).resolves.toBe('error');
    await expect(verifyTurnstile('tok', null, 'sek', reply('{"success":false,"error-codes":["invalid-input-secret"]}'))).resolves.toBe('error');
  });
});
