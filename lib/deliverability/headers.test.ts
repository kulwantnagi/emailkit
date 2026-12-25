import { describe, expect, it } from 'vitest';
import { feedbackId, listId } from './headers';

const app = 'https://mail.aigrowthskool.com';
const campaign = { kind: 'CAMPAIGN', broadcastRecipientId: 'r1', broadcastId: 'ckx1' } as const;

describe('feedbackId', () => {
  it('campaign feedback id', () => {
    expect(feedbackId(campaign, 'ckx1', app)).toBe('ckx1:campaign:mail-aigrowthskool-com:emailkit');
  });

  it('strips characters Gmail won’t accept', () => {
    expect(feedbackId(campaign, 'a_b:c d/é1', 'http://my_host.example.com:3000/x')).toBe(
      'abcd1:campaign:myhost-example-com:emailkit'
    );
  });

  it('is never longer than 120 characters', () => {
    const value = feedbackId(campaign, 's'.repeat(200), `https://${'a'.repeat(60)}.${'b'.repeat(60)}.com`);
    expect(value.length).toBeLessThanOrEqual(120);
    expect(value.split(':')).toHaveLength(4);
  });
});

describe('listId', () => {
  it('names the company and the instance', () => {
    expect(listId('AI Growth Skool', app)).toBe('AI Growth Skool <newsletter.mail-aigrowthskool-com>');
  });

  it('is the bare identifier without a company name', () => {
    expect(listId(null, app)).toBe('<newsletter.mail-aigrowthskool-com>');
    expect(listId('  ', app)).toBe('<newsletter.mail-aigrowthskool-com>');
  });

  it('quotes a name with punctuation and keeps out line breaks', () => {
    expect(listId('Acme, "Inc."\r\nBcc: x', app)).toBe('"Acme, \\"Inc.\\" Bcc: x" <newsletter.mail-aigrowthskool-com>');
  });

  it('encodes a non-ASCII name so the header stays printable ASCII', () => {
    const value = listId('Café ' + 'é'.repeat(200), app);
    expect(value).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <newsletter\.mail-aigrowthskool-com>$/);
    expect(value.split(' ')[0].length).toBeLessThanOrEqual(75);
  });
});
