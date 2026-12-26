import { describe, expect, it } from 'vitest';
import { classifyRejection, deferralScope } from './rejection';

const kind = (status: number | undefined, error: string, errorType?: string) =>
  classifyRejection({ status, error, errorType }, 'reader@acme.com');

/** How nodemailer reports a reply to RCPT TO, whatever the code. */
const rcpt = (reply: string) => `Can't send mail - all recipients were rejected: ${reply}`;

describe('classifyRejection', () => {
  it.each([
    [undefined, rcpt('550 5.1.1 <reader@acme.com>: Recipient address rejected: User unknown'), undefined],
    [undefined, rcpt('550 5.1.1 user unknown in relay recipient table'), undefined],
    [undefined, rcpt('550 5.1.2 Bad destination system'), undefined],
    [undefined, rcpt('501 5.1.3 Bad recipient address syntax'), undefined],
    [undefined, rcpt('550 5.1.6 Mailbox has moved'), undefined],
    [undefined, rcpt('550 No such user here'), undefined],
    [undefined, rcpt("550 Mailbox doesn't exist"), undefined],
    [undefined, 'Message failed: 550 mailbox does not exist', undefined],
    [422, 'Invalid `to` field. The email address needs to follow the email@example.com format.', undefined],
    [400, 'email is not valid in to', undefined],
    [400, '{"errors":[{"message":"Does not contain a valid address.","field":"personalizations.0.to.0.email"}]}', undefined],
  ])('%s %s is about the recipient', (status, error, type) => {
    expect(kind(status, error, type)).toBe('recipient');
  });

  it.each([
    [undefined, rcpt('451 4.7.1 Ratelimit "hostinger_out_ratelimit" exceeded'), undefined],
    [undefined, rcpt('450 4.2.0 <reader@acme.com>: Recipient address rejected: Greylisted'), undefined],
    [undefined, rcpt('451 4.3.0 <reader@acme.com>: Temporary lookup failure'), undefined],
    [undefined, rcpt('450 4.1.1 <reader@acme.com>: User unknown'), undefined],
    [undefined, 'Message failed: 421 Try again later', undefined],
  ])('%s %s is temporary', (status, error, type) => {
    expect(kind(status, error, type)).toBe('temporary');
  });

  it.each([
    [undefined, rcpt('554 5.7.1 <reader@acme.com>: Relay access denied'), undefined],
    [undefined, rcpt('554 5.7.1 Service unavailable; Client host [1.2.3.4] blocked using zen.spamhaus.org'), undefined],
    [undefined, 'Message failed: 554 5.7.1 Your IP is blacklisted', undefined],
    [422, 'Invalid `reply_to` field. The email address needs to follow the email@example.com format.', undefined],
    [400, 'replyTo email is not valid', undefined],
    [undefined, 'Resend API key is not configured in settings.', undefined],
    [401, 'Invalid email or password', undefined],
    [403, 'You can only send testing emails to your own email address', undefined],
    [400, 'Email address is not verified. The following identities failed the check in region US-EAST-1: reader@acme.com', 'MessageRejected'],
    [400, 'Sending paused for this account.', 'SendingPausedException'],
    [400, 'sender email is not valid', undefined],
    [422, 'Invalid `from` field. The email address needs to follow the email@example.com format.', undefined],
    [422, 'Missing `subject` field.', undefined],
    [429, 'Too many requests', undefined],
    [undefined, 'Invalid login: 535 5.7.8 authentication failed', undefined],
  ])('%s %s is about our account', (status, error, type) => {
    expect(kind(status, error, type)).toBe('account');
  });

  it.each([
    [400, "Amazon SES BadRequestException: Missing final '@domain'", 'BadRequestException'],
    [400, 'Bad request', 'BadRequestException'],
    [422, 'Validation failed', undefined],
    [400, 'Something went wrong for reader@acme.com', 'MessageRejected'],
    [undefined, rcpt('550 Requested action not taken'), undefined],
  ])('%s %s is unknown', (status, error, type) => {
    expect(kind(status, error, type)).toBe('unknown');
  });

  it('reads an enhanced code after a multiline reply code', () => {
    expect(kind(undefined, rcpt('550-5.1.1 The email account that you tried to reach does not exist'))).toBe('recipient');
    expect(kind(undefined, rcpt('450-4.2.1 The user you are trying to contact is receiving mail too quickly'))).toBe('temporary');
  });

  // Codes inside an IP address or a link are not SMTP status codes.
  it.each([
    [rcpt('550 Rejected by host 10.5.1.2')],
    ['Message failed: 550 See https://help.example.com/5.1.1'],
    ['Message failed: 550 host 5.1.1.4 said no'],
    [rcpt('550 Rejected by 10.5.7.1')],
    ['Message failed: 550 See https://kb.example.com/5.7.1'],
    ['Message failed: 550 host 5.7.1.9 said no'],
    ['Message failed: 550 host 10.450 4.2.0 said no'],
    ['Message failed: 550 See https://kb.example.com/451-4.3.0'],
    ['Message failed: 550 host said 451 4.3.0.7'],
    ['Message failed: 550 host [10.5.1.2] said no'],
    ['Message failed: 550 host (5.1.1.4) said no'],
    ['Message failed: 550 See https://help.example.com/5.1.1/'],
    ['Message failed: 550 host [10.5.7.1] said no'],
    ['Message failed: 550 See https://kb.example.com/5.7.1/'],
    ['Message failed: 550 host [10.4.3.0] said no'],
    ['Message failed: 550 See https://kb.example.com/4.3.0/'],
  ])('%s is not read as a status code', (error) => {
    expect(kind(undefined, error)).toBe('unknown');
  });

  // qmail and others write the code in brackets.
  it.each([
    ['(5.1.1)', 'recipient'],
    ['(#5.1.1)', 'recipient'],
    ['[5.1.1]', 'recipient'],
    ['#5.1.1', 'recipient'],
    ['(5.7.1)', 'account'],
    ['(#5.7.1)', 'account'],
    ['[5.7.1]', 'account'],
    ['#5.7.1', 'account'],
    ['(4.3.0)', 'temporary'],
    ['(#4.3.0)', 'temporary'],
    ['[4.3.0]', 'temporary'],
    ['#4.3.0', 'temporary'],
  ])('a code written as %s is read', (code, expected) => {
    expect(kind(undefined, `Remote host said: message refused ${code}`)).toBe(expected);
  });

  // x.1.7 and x.1.8 are about our sender address or domain, not the recipient.
  it.each([
    [rcpt('450 4.1.8 <news@ourdomain.test>: Sender address rejected: Domain not found')],
    ['Message failed: 450 4.1.8 Domain not found'],
    [rcpt('450 4.1.7 Mailbox syntax incorrect')],
    [rcpt('553 5.1.8 Domain of address does not exist')],
    ['Remote host said: message refused (#5.1.8)'],
    ['Remote host said: message refused [4.1.7]'],
  ])('%s is about our account', (error) => {
    expect(kind(undefined, error)).toBe('account');
  });
});

describe('deferralScope', () => {
  const scope = (error: string) => deferralScope({ error }, 'reader@acme.com');

  it.each([
    [rcpt('450 4.2.0 <reader@acme.com>: Recipient address rejected: Greylisted')],
    [rcpt('452 4.2.2 Mailbox full')],
    [rcpt('450 4.1.1 <reader@acme.com>: User unknown')],
    [rcpt('451 4.3.0 <reader@acme.com>: Temporary lookup failure')],
    [rcpt('450-4.2.1 The user you are trying to contact is receiving mail too quickly')],
    ['Remote host said: mailbox busy [4.2.1]'],
    ['Remote host said: mailbox full (#4.2.2)'],
  ])('%s concerns the recipient', (error) => {
    expect(scope(error)).toBe('recipient');
  });

  it.each([
    [rcpt('451 4.7.1 Ratelimit "hostinger_out_ratelimit" exceeded')],
    [rcpt('451 4.7.1 <reader@acme.com>: Try again later')],
    [rcpt('450 4.2.0 <reader@acme.com>: Too many connections, throttled')],
    ['Message failed: 421 Try again later'],
    [rcpt('421 4.2.1 <reader@acme.com>: Service not available, closing channel')],
    ['Message failed: 451 4.3.0 Temporary server error'],
    [rcpt('451 Temporary local problem')],
    [rcpt('451 Rejected from 10.4.2.1')],
    ['Remote host said: try again later (#4.7.1)'],
    [rcpt('450 4.1.8 <news@ourdomain.test>: Sender address rejected: Domain not found')],
    [rcpt('450 4.1.7 <reader@acme.com>: Mailbox syntax incorrect')],
  ])('%s concerns the connection', (error) => {
    expect(scope(error)).toBe('connection');
  });
});
