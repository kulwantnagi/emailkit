import { describe, expect, it } from 'vitest';
import { isSnsUrl, parseBrevoEvent, parseResendEvent, parseSesEvent } from './bounces';
import { strongerReason } from '@/lib/contacts/suppression';

describe('parseBrevoEvent', () => {
  it('maps bounce and spam events and ignores the rest', () => {
    expect(
      parseBrevoEvent([
        { event: 'hard_bounce', email: 'A@Example.com', reason: 'no such user', 'message-id': '<1@brevo>' },
        { event: 'soft_bounce', email: 'b@example.com' },
        { event: 'spam', email: 'c@example.com' },
        { event: 'delivered', email: 'd@example.com' },
        { event: 'hard_bounce' },
      ])
    ).toEqual([
      { email: 'a@example.com', kind: 'hard_bounce', reason: 'no such user', messageId: '<1@brevo>' },
      { email: 'b@example.com', kind: 'soft_bounce', reason: 'soft_bounce', messageId: undefined },
      { email: 'c@example.com', kind: 'complaint', reason: 'spam', messageId: undefined },
    ]);
    expect(parseBrevoEvent({ event: 'blocked', email: 'x@y.co' })[0].kind).toBe('hard_bounce');
  });
});

describe('parseSesEvent', () => {
  it('reads permanent and transient bounces', () => {
    const base = { mail: { messageId: 'ses-1' } };
    expect(
      parseSesEvent({
        ...base,
        notificationType: 'Bounce',
        bounce: { bounceType: 'Permanent', bouncedRecipients: [{ emailAddress: 'A@x.co', diagnosticCode: '550 gone' }] },
      })
    ).toEqual([{ email: 'a@x.co', kind: 'hard_bounce', reason: '550 gone', messageId: 'ses-1' }]);
    expect(
      parseSesEvent({
        ...base,
        eventType: 'Bounce',
        bounce: { bounceType: 'Transient', bounceSubType: 'MailboxFull', bouncedRecipients: [{ emailAddress: 'a@x.co' }] },
      })[0]
    ).toMatchObject({ kind: 'soft_bounce', reason: 'MailboxFull' });
  });

  it('reads complaints and ignores deliveries and junk', () => {
    expect(
      parseSesEvent({ notificationType: 'Complaint', complaint: { complainedRecipients: [{ emailAddress: 'a@x.co' }] } })
    ).toEqual([{ email: 'a@x.co', kind: 'complaint', reason: 'Marked as spam', messageId: undefined }]);
    expect(parseSesEvent({ notificationType: 'Delivery' })).toEqual([]);
    expect(parseSesEvent(null)).toEqual([]);
  });
});

describe('parseResendEvent', () => {
  it('maps bounced and complained events', () => {
    expect(parseResendEvent({ type: 'email.bounced', data: { to: ['A@x.co'], email_id: 're_1' } })).toEqual([
      { email: 'a@x.co', kind: 'hard_bounce', reason: 'Bounced', messageId: 're_1' },
    ]);
    expect(parseResendEvent({ type: 'email.complained', data: { to: 'a@x.co' } })[0].kind).toBe('complaint');
    expect(parseResendEvent({ type: 'email.delivered', data: { to: ['a@x.co'] } })).toEqual([]);
  });
});

describe('isSnsUrl', () => {
  it('accepts only Amazon SNS over https', () => {
    expect(isSnsUrl('https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription')).toBe(true);
    expect(isSnsUrl('http://sns.us-east-1.amazonaws.com/')).toBe(false);
    expect(isSnsUrl('https://sns.us-east-1.amazonaws.com.evil.example/')).toBe(false);
    expect(isSnsUrl('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(isSnsUrl(undefined)).toBe(false);
  });
});

describe('strongerReason', () => {
  it('never downgrades a bounce or complaint', () => {
    expect(strongerReason('COMPLAINT', 'UNSUBSCRIBED')).toBe('COMPLAINT');
    expect(strongerReason('UNSUBSCRIBED', 'BOUNCED')).toBe('BOUNCED');
    expect(strongerReason(null, 'MANUAL')).toBe('MANUAL');
  });
});
