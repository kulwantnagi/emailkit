import { describe, expect, it } from 'vitest';
import { getSesAccount } from './ses-account';
import { planBatch, sesLimitsFrom } from '@/lib/deliverability/pace';

const creds = { accessKeyId: 'AKIAEXAMPLEKEY000000', secretAccessKey: 'example-secret-key', region: 'ap-south-1' };
const fixture = {
  SendQuota: { Max24HourSend: 50000, MaxSendRate: 14, SentLast24Hours: 800 },
  ProductionAccessEnabled: true,
  EnforcementStatus: 'HEALTHY',
  SendingEnabled: true,
};

describe('getSesAccount', () => {
  it('parses the account JSON and signs a GET to the account endpoint', async () => {
    let seen: Request | undefined;
    const result = await getSesAccount(creds, async (req) => {
      seen = req;
      return new Response(JSON.stringify(fixture), { status: 200 });
    });
    expect(result).toEqual({
      maxSendRate: 14,
      max24HourSend: 50000,
      sentLast24Hours: 800,
      productionAccess: true,
      enforcementStatus: 'HEALTHY',
      sendingEnabled: true,
    });
    expect(seen!.method).toBe('GET');
    expect(seen!.url).toBe('https://email.ap-south-1.amazonaws.com/v2/email/account');
    expect(seen!.headers.get('authorization')).toContain('AWS4-HMAC-SHA256');
  });

  it('returns the SES error when access is denied', async () => {
    const result = await getSesAccount(creds, async () =>
      new Response(JSON.stringify({ message: 'not authorized to perform ses:GetAccount' }), {
        status: 403,
        headers: { 'x-amzn-errortype': 'AccessDeniedException:' },
      })
    );
    expect(result).toEqual({ error: expect.stringContaining('ses:GetAccount') });
  });

  it('returns an error for a bad region without calling SES', async () => {
    const result = await getSesAccount({ ...creds, region: 'nowhere' }, async () => {
      throw new Error('should not be called');
    });
    expect('error' in result).toBe(true);
  });

  it('returns an error when the request itself fails', async () => {
    const result = await getSesAccount(creds, async () => {
      throw new Error('socket closed');
    });
    expect(result).toEqual({ error: expect.stringContaining('socket closed') });
  });

  it('returns an error when the reply has no quota', async () => {
    const result = await getSesAccount(creds, async () => new Response('{}', { status: 200 }));
    expect('error' in result).toBe(true);
  });
});

describe('getSesAccount robustness', () => {
  it('a fetcher that never resolves until aborted gives { error }', async () => {
    const result = await getSesAccount(
      creds,
      (req) => new Promise<Response>((_, reject) => req.signal.addEventListener('abort', () => reject(new Error('aborted')))),
      20
    );
    expect(result).toEqual({ error: expect.stringContaining('abort') });
  });

  it('missing Max24HourSend falls back to 40', async () => {
    const { SendQuota, ...rest } = fixture;
    const body = { ...rest, SendQuota: { MaxSendRate: 14, SentLast24Hours: 5 } };
    const result = await getSesAccount(creds, async () => new Response(JSON.stringify(body), { status: 200 }));
    expect('error' in result).toBe(true);
    const plan = planBatch({ configured: 0, provider: 'SES', ses: sesLimitsFrom(result), windowSeconds: 40 });
    expect(plan).toEqual({ size: 40, spacingMs: 0 });
  });
});
