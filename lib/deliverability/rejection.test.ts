import { describe, expect, it } from 'vitest';
import { classifyRejection } from './rejection';

const kind = (status: number | undefined, error: string, errorType?: string) =>
  classifyRejection({ status, error, errorType }, 'reader@acme.com');

describe('classifyRejection', () => {
  it.each([
    [400, 'Address blacklisted: reader@acme.com', 'MessageRejected'],
    [400, "Missing final '@domain'", 'BadRequestException'],
    [422, 'Invalid `to` field. The email address needs to follow the email@example.com format.', undefined],
    [400, 'email is not valid in to', undefined],
    [400, '{"errors":[{"message":"Does not contain a valid address.","field":"personalizations.0.to.0.email"}]}', undefined],
    [undefined, "Can't send mail - all recipients were rejected: 550 5.1.1 user unknown", undefined],
  ])('%s %s is about the recipient', (status, error, type) => {
    expect(kind(status, error, type)).toBe('recipient');
  });

  it.each([
    [undefined, 'Resend API key is not configured in settings.', undefined],
    [401, 'Invalid email or password', undefined],
    [403, 'You can only send testing emails to your own email address', undefined],
    [400, 'Email address is not verified. The following identities failed the check in region US-EAST-1: reader@acme.com', 'MessageRejected'],
    [400, 'Sending paused for this account.', 'SendingPausedException'],
    [400, 'sender email is not valid', undefined],
    [422, 'Invalid `from` field. The email address needs to follow the email@example.com format.', undefined],
    [429, 'Too many requests', undefined],
    [undefined, 'Invalid login: 535 5.7.8 authentication failed', undefined],
  ])('%s %s is about our account', (status, error, type) => {
    expect(kind(status, error, type)).toBe('account');
  });

  it('is unknown when the reply says neither', () => {
    expect(kind(400, 'Bad request', 'BadRequestException')).toBe('unknown');
  });
});
