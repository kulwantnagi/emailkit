import { describe, expect, it } from 'vitest';
import { classifyRejection } from './rejection';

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
});
