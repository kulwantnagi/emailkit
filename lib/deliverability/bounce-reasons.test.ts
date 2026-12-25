import { describe, expect, it } from 'vitest';
import { bounceKindValue, classifyBounce, displayReason, hasMailboxGoneSignal, safeReason } from './bounce-reasons';

describe('classifyBounce', () => {
  it('unsolicited', () => {
    expect(classifyBounce('550-5.7.1 [x] Our system has detected that this message is likely unsolicited').kind).toBe('unsolicited');
  });
  it('blocklist, with the list name lowercased', () => {
    expect(classifyBounce('554 5.7.1 Service unavailable; Client host blocked using zen.spamhaus.org')).toEqual({
      kind: 'blocklist',
      list: 'spamhaus',
    });
    expect(classifyBounce('Listed on Barracuda and SpamCop').list).toBe('barracuda');
  });
  it('blocklist without a known list name has no list', () => {
    expect(classifyBounce('Your IP is on a blacklist')).toEqual({ kind: 'blocklist' });
  });
  it('mailbox_full', () => {
    expect(classifyBounce('452 4.2.2 The email account that you tried to reach is over quota').kind).toBe('mailbox_full');
  });
  it('no_such_user', () => {
    expect(classifyBounce('550 5.1.1 The email account that you tried to reach does not exist').kind).toBe('no_such_user');
  });
  it('rate_limited wins over unsolicited', () => {
    expect(classifyBounce('421-4.7.28 Gmail has detected an unusual rate of unsolicited mail').kind).toBe('rate_limited');
  });
  it('MailboxFull without a space is mailbox_full', () => {
    expect(classifyBounce('MailboxFull').kind).toBe('mailbox_full');
  });
  it('abandoned', () => {
    expect(classifyBounce('550 The account has been disabled').kind).toBe('abandoned');
  });
  it('other', () => {
    expect(classifyBounce('something odd').kind).toBe('other');
    expect(classifyBounce('').kind).toBe('other');
  });
});

describe('safeReason', () => {
  it('strips tokens and IPs', () => {
    const out = safeReason('Rejected from 203.0.113.7 token abcdefghijklmnopqrstuvwxyz0123 see https://example.com/a/b?x=1');
    expect(out).not.toMatch(/203\.0\.113\.7/);
    expect(out).not.toMatch(/abcdefghijklmnopqrstuvwxyz0123/);
    expect(out).not.toMatch(/https?:|example\.com\/a/);
    expect(out).toContain('Rejected');
  });
  it('strips email addresses', () => {
    const out = safeReason('550 5.1.1 <jane.doe@example.com>: Recipient address rejected');
    expect(out).not.toMatch(/jane|@|example\.com/);
    expect(out).toContain('Recipient address rejected');
  });
  it('strips IPv6', () => {
    expect(safeReason('from 2001:db8::ff00:42:8329 blocked')).not.toMatch(/2001/);
  });
  it('keeps a time like 10:30:15', () => {
    expect(safeReason('Delayed at 10:30:15 retry')).toBe('Delayed at 10:30:15 retry');
  });
  it('caps at 160 characters', () => {
    expect(safeReason('word '.repeat(100))!.length).toBeLessThanOrEqual(160);
  });
  it('returns null when nothing is left', () => {
    expect(safeReason('')).toBeNull();
    expect(safeReason('   ')).toBeNull();
    expect(safeReason('203.0.113.7')).toBeNull();
    expect(safeReason('a@b.co')).toBeNull();
  });
});

describe('displayReason', () => {
  it('shows a bounce with its safe reason', () => {
    expect(displayReason('BOUNCED', 'Bounced: 550 5.1.1 jane@example.com does not exist')).toBe('Bounced: 550 5.1.1 does not exist');
  });
  it('shows only Bounced when nothing is left', () => {
    expect(displayReason('BOUNCED', 'Bounced: jane@example.com')).toBe('Bounced');
    expect(displayReason('BOUNCED', null)).toBe('Bounced');
  });
  it('scrubs other statuses and returns null for no error', () => {
    expect(displayReason('FAILED', 'timeout to 10.0.0.1')).toBe('timeout to');
    expect(displayReason('SENT', null)).toBeNull();
  });
});

describe('hasMailboxGoneSignal', () => {
  it('is true for a missing or abandoned mailbox, false for a plain refusal or a full mailbox', () => {
    expect(hasMailboxGoneSignal('550 5.1.1 user unknown considered spam')).toBe(true);
    expect(hasMailboxGoneSignal('account has been suspended')).toBe(true);
    expect(hasMailboxGoneSignal('550 5.7.1 message considered spam')).toBe(false);
    expect(hasMailboxGoneSignal('mailbox full')).toBe(false);
  });
});

describe('classifyBounce ignores echoed addresses and hosts', () => {
  it('an echoed recipient address cannot match a list name', () => {
    const text = '550 <jane@absorbshealth.com> mailbox unavailable';
    expect(classifyBounce(text).kind).toBe('no_such_user');
    expect(hasMailboxGoneSignal(text)).toBe(true);
  });
  it('an echoed host cannot match a list name or a blocklist word', () => {
    expect(classifyBounce('550 5.1.1 user unknown at mx.blacklistbusters.com').kind).toBe('no_such_user');
    expect(classifyBounce('550 relay mail.sorbsville.net said: no such user').kind).toBe('no_such_user');
    expect(classifyBounce('550 see https://help.blocklist-free.example/user-unknown for help').kind).toBe('other');
  });
  it('two sentences run together are not taken for a host', () => {
    expect(classifyBounce('550 user unknown.Please check the address').kind).toBe('no_such_user');
    expect(classifyBounce('550 no such user.please check the address').kind).toBe('no_such_user');
  });
  it('list names are whole words', () => {
    expect(classifyBounce('message absorbs quota').kind).not.toBe('blocklist');
    expect(classifyBounce('Listed on Spamhaus').list).toBe('spamhaus');
    expect(classifyBounce('IP blocklisted by our policy').kind).toBe('blocklist');
    expect(classifyBounce('your server is blacklisted').kind).toBe('blocklist');
  });
  it.each([
    ['blocked using zen.spamhaus.org', 'blocklist:spamhaus'],
    ['554 Service unavailable; Client host [1.2.3.4] blocked using dnsbl.sorbs.net', 'blocklist:sorbs'],
    ['554 URL in message is listed on multi.surbl.org', 'blocklist:surbl'],
    ['554 Rejected: listed at b.barracudacentral.org', 'blocklist:barracuda'],
    ['554 5.7.1 rejected, see https://www.spamhaus.org/query/ip/1.2.3.4', 'blocklist:spamhaus'],
    ['550 blocked by bl.spamcop.net', 'blocklist:spamcop'],
  ])('a blocklist host stays detectable: %s', (text, value) => {
    expect(bounceKindValue(text)).toBe(value);
  });
});

describe('mailbox-gone phrases', () => {
  it.each([
    '550 mailbox unavailable',
    '550 5.1.1 unknown user',
    '550 user unknown',
    '550 5.1.1 user not found',
    '550 no mailbox here by that name',
    '550 no such mailbox',
    '550 5.1.10 RESOLVER.ADR.RecipientNotFound; Recipient not found by SMTP address lookup',
    '550 5.1.10 RESOLVER.ADR.RecipientNotFound',
    'RecipientNotFound',
    "554 delivery error: dd This user doesn't have a yahoo.com account (bob@yahoo.com) [0]",
    '550 This user doesn’t have a yahoo.com account',
    '550 5.1.1 The email account does not have an account here',
  ])('%s is no_such_user and a mailbox-gone signal', (text) => {
    expect(classifyBounce(text).kind).toBe('no_such_user');
    expect(hasMailboxGoneSignal(text)).toBe(true);
  });
});
