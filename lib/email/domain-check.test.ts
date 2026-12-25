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
