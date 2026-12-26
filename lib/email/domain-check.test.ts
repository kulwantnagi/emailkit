import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkSenderDomain, domainOf, lookupViaDoh, type DnsLookup } from './domain-check';

function dns(records: Record<string, string[]>): DnsLookup {
  return async (name, type) => records[`${type} ${name}`] ?? [];
}

describe('domainOf', () => {
  it('takes the domain of a valid address only', () => {
    expect(domainOf('Mail@EmailKit.online')).toBe('emailkit.online');
    expect(domainOf('nope')).toBeNull();
    expect(domainOf('a@localhost')).toBeNull();
    expect(domainOf('a@bad_domain.com')).toBeNull();
  });
});

describe('checkSenderDomain', () => {
  it('passes a fully authenticated Brevo domain', async () => {
    const result = await checkSenderDomain(
      'example.com',
      'BREVO',
      dns({
        'TXT example.com': ['google-site-verification=x', 'v=spf1 include:spf.brevo.com ~all'],
        'TXT _dmarc.example.com': ['v=DMARC1; p=quarantine; rua=mailto:d@example.com'],
        'CNAME brevo1._domainkey.example.com': ['b1.example-com.dkim.brevo.com.'],
      })
    );
    expect(result.map((r) => [r.key, r.state])).toEqual([
      ['spf', 'pass'],
      ['dkim', 'pass'],
      ['dmarc', 'pass'],
    ]);
    expect(result[2].detail).toContain('Policy: quarantine');
  });

  it('fails what is missing and flags duplicate SPF records', async () => {
    const result = await checkSenderDomain(
      'example.com',
      'RESEND',
      dns({ 'TXT example.com': ['v=spf1 a ~all', 'v=spf1 mx ~all'] })
    );
    expect(result.map((r) => r.state)).toEqual(['fail', 'fail', 'fail']);
    expect(result[0].detail).toContain('2 SPF records');
  });

  it('accepts a DMARC record inherited from the parent domain', async () => {
    const result = await checkSenderDomain(
      'mail.example.com',
      'SES',
      dns({ 'TXT _dmarc.example.com': ['v=DMARC1; p=reject'] })
    );
    expect(result[2]).toMatchObject({ key: 'dmarc', state: 'pass' });
  });

  it('says DKIM cannot be checked for Amazon SES, and reports lookup failures as unknown', async () => {
    const ses = await checkSenderDomain('example.com', 'SES', dns({}));
    expect(ses[1]).toMatchObject({ key: 'dkim', state: 'unknown' });

    const failing: DnsLookup = async () => {
      throw new Error('network');
    };
    const down = await checkSenderDomain('example.com', 'BREVO', failing);
    expect(down.map((r) => r.state)).toEqual(['unknown', 'unknown', 'unknown']);
  });
});

describe('resolver errors', () => {
  afterEach(() => vi.unstubAllGlobals());
  const resolver = (Status: number) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ Status })));

  it('reads SERVFAIL and REFUSED as unknown, not as a missing record', async () => {
    for (const status of [2, 5]) {
      resolver(status);
      await expect(lookupViaDoh('example.com', 'TXT')).rejects.toThrow();
      const result = await checkSenderDomain('example.com', 'BREVO');
      expect(result.map((r) => r.state)).toEqual(['unknown', 'unknown', 'unknown']);
    }
  });

  it('reads NOERROR without an answer and NXDOMAIN as no record', async () => {
    for (const status of [0, 3]) {
      resolver(status);
      expect(await lookupViaDoh('example.com', 'TXT')).toEqual([]);
    }
  });
});

describe('DMARC on a multi-part suffix', () => {
  it('finds the organisation record above a .co.uk subdomain', async () => {
    const result = await checkSenderDomain(
      'a.news.brand.co.uk',
      'SES',
      dns({ 'TXT _dmarc.brand.co.uk': ['v=DMARC1; p=none'] })
    );
    expect(result[2]).toMatchObject({ key: 'dmarc', state: 'pass' });
  });
});

describe('Amazon SES data', () => {
  afterEach(() => vi.restoreAllMocks());
  const identity = { verified: true, dkim: 'SUCCESS' as const, dkimSigning: true, mailFromDomain: 'mail.example.com', mailFromStatus: 'SUCCESS' };
  const account = {
    maxSendRate: 14,
    max24HourSend: 50000,
    sentLast24Hours: 0,
    productionAccess: true,
    enforcementStatus: 'HEALTHY',
    sendingEnabled: true,
  };
  const check = async (ses: Parameters<typeof checkSenderDomain>[3]) =>
    Object.fromEntries((await checkSenderDomain('example.com', 'SES', dns({}), ses)).map((c) => [c.key, c]));

  it('SES DKIM SUCCESS passes', async () => {
    const result = await check({ identity, account });
    expect(result.dkim.state).toBe('pass');
    expect(result.mailfrom.state).toBe('pass');
    expect(result.account.state).toBe('pass');
    expect(Object.keys(result)).toEqual(['spf', 'dkim', 'dmarc', 'mailfrom', 'account']);
  });

  it('DKIM signing switched off fails, even when verified', async () => {
    const result = await check({ identity: { ...identity, dkimSigning: false }, account });
    expect(result.dkim).toMatchObject({
      state: 'fail',
      detail: 'DKIM signing is turned off for this identity in Amazon SES. Turn it on in the SES console.',
    });
  });

  it('every other DKIM status fails with something to do', async () => {
    for (const dkim of ['PENDING', 'NOT_STARTED', 'TEMPORARY_FAILURE', 'FAILED'] as const) {
      const result = await check({ identity: { ...identity, dkim }, account });
      expect(result.dkim.state).toBe('fail');
      expect(result.dkim.detail).toContain('CNAME');
    }
    const pending = await check({ identity: { ...identity, dkim: 'PENDING' }, account });
    expect(pending.dkim.detail).toBe('DKIM is still being verified by Amazon SES. Add the 3 CNAME records SES gave you.');
  });

  it('an unverified domain says so', async () => {
    const result = await check({ identity: { ...identity, verified: false }, account });
    expect(result.dkim.state).toBe('fail');
    expect(result.dkim.detail).toContain('not verified in Amazon SES');
  });

  it('no MAIL FROM warns', async () => {
    const none = await check({ identity: { ...identity, mailFromDomain: null, mailFromStatus: null }, account });
    expect(none.mailfrom.state).toBe('warn');
    const pending = await check({ identity: { ...identity, mailFromStatus: 'PENDING' }, account });
    expect(pending.mailfrom.state).toBe('warn');
    expect(pending.mailfrom.detail).toContain('mail.example.com');
  });

  it('sandbox fails', async () => {
    const result = await check({ identity, account: { ...account, productionAccess: false } });
    expect(result.account).toMatchObject({
      state: 'fail',
      detail: 'Your SES account is in the sandbox: it can only send to verified addresses',
    });
  });

  it('an enforcement status other than HEALTHY fails', async () => {
    const result = await check({ identity, account: { ...account, enforcementStatus: 'PROBATION' } });
    expect(result.account.state).toBe('fail');
    expect(result.account.detail).toContain('PROBATION');
  });

  it('paused sending fails the account, even when HEALTHY', async () => {
    const result = await check({ identity, account: { ...account, sendingEnabled: false } });
    expect(result.account).toMatchObject({
      state: 'fail',
      detail: 'Amazon SES has paused sending for this account. Check the account dashboard in the SES console.',
    });
  });

  it('identity error leaves DKIM unknown', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = await check({ identity: { error: 'Amazon SES Boom: secret arn:aws:iam::123' }, account });
    expect(result.dkim).toMatchObject({ state: 'unknown', detail: 'Could not read the domain from Amazon SES. Try again in a moment.' });
    expect(result.mailfrom.state).toBe('unknown');
    expect(result.account.state).toBe('pass');
    expect(warn.mock.calls.flat().join(' ')).toContain('arn:aws:iam::123');
  });

  it('never puts raw SES error text in a detail', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const denied = 'Amazon SES AccessDeniedException: User arn:aws:iam::123 is not authorized';
    const result = await check({ identity: { error: denied }, account: { error: denied } });
    expect(result.dkim.detail).toBe('Amazon SES refused the request: the access key needs ses:GetEmailIdentity');
    expect(result.account).toMatchObject({
      state: 'unknown',
      detail: 'Amazon SES refused the request: the access key needs ses:GetAccount',
    });
    const missing = await check({ identity: { error: 'Amazon SES NotFoundException: nope' }, account });
    expect(missing.dkim.detail).toBe('This domain is not set up as an identity in Amazon SES');
    expect(JSON.stringify([result, missing])).not.toContain('arn:aws');
  });
});
