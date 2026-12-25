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
        { event: 'opened', email: 'd@example.com' },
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

  it('carries the SES bounce type and subtype', () => {
    const [event] = parseSesEvent({
      notificationType: 'Bounce',
      mail: { messageId: 'ses-2' },
      bounce: { bounceType: 'Permanent', bounceSubType: 'NoEmail', bouncedRecipients: [{ emailAddress: 'a@x.co', diagnosticCode: '550 spam' }] },
    });
    expect(event).toMatchObject({ kind: 'hard_bounce', reason: '550 spam', subtype: 'Permanent/NoEmail' });
  });

  it('reads complaints and ignores deliveries and junk', () => {
    expect(
      parseSesEvent({ notificationType: 'Complaint', complaint: { complainedRecipients: [{ emailAddress: 'a@x.co' }] } })
    ).toEqual([{ email: 'a@x.co', kind: 'complaint', reason: 'Marked as spam', messageId: undefined }]);
    expect(parseSesEvent({ notificationType: 'Send' })).toEqual([]);
    expect(parseSesEvent(null)).toEqual([]);
  });
});

describe('parseResendEvent', () => {
  it('maps bounced and complained events', () => {
    expect(parseResendEvent({ type: 'email.bounced', data: { to: ['A@x.co'], email_id: 're_1' } })).toEqual([
      { email: 'a@x.co', kind: 'hard_bounce', reason: 'Bounced', messageId: 're_1' },
    ]);
    expect(parseResendEvent({ type: 'email.complained', data: { to: 'a@x.co' } })[0].kind).toBe('complaint');
    expect(parseResendEvent({ type: 'email.opened', data: { to: ['a@x.co'] } })).toEqual([]);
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

describe('delivery, delay and rejection events', () => {
  it('Brevo: delivered and deferred, and deferred is no longer a soft bounce', () => {
    expect(parseBrevoEvent({ event: 'delivered', email: 'a@x.co', 'message-id': '<1>' })).toEqual([
      { email: 'a@x.co', kind: 'delivered', reason: 'delivered', messageId: '<1>' },
    ]);
    expect(parseBrevoEvent({ event: 'deferred', email: 'a@x.co', reason: 'greylisted' })[0]).toMatchObject({
      kind: 'deferred',
      reason: 'greylisted',
    });
  });

  it('SES: Delivery, DeliveryDelay, Reject and Rendering Failure', () => {
    const mail = { messageId: 'ses-1', destination: ['A@x.co'] };
    expect(
      parseSesEvent({ eventType: 'Delivery', mail, delivery: { recipients: ['A@x.co'], timestamp: '2026-12-01T10:00:00Z' } })
    ).toEqual([{ email: 'a@x.co', kind: 'delivered', reason: 'Delivered', messageId: 'ses-1', at: '2026-12-01T10:00:00Z' }]);
    expect(
      parseSesEvent({
        eventType: 'DeliveryDelay',
        mail,
        deliveryDelay: { delayType: 'MailboxFull', delayedRecipients: [{ emailAddress: 'a@x.co', diagnosticCode: '452 full' }] },
      })
    ).toEqual([{ email: 'a@x.co', kind: 'deferred', reason: 'MailboxFull: 452 full', messageId: 'ses-1' }]);
    expect(parseSesEvent({ eventType: 'Reject', mail, reject: { reason: 'Bad content' } })).toEqual([
      { email: 'a@x.co', kind: 'rejected', reason: 'Bad content', messageId: 'ses-1' },
    ]);
    expect(
      parseSesEvent({ eventType: 'Rendering Failure', mail, failure: { errorMessage: 'Missing variable' } })[0]
    ).toMatchObject({ kind: 'rejected', reason: 'Missing variable' });
  });

  it('Resend: delivered and delivery_delayed', () => {
    expect(parseResendEvent({ type: 'email.delivered', data: { to: ['a@x.co'], email_id: 're_1' } })).toEqual([
      { email: 'a@x.co', kind: 'delivered', reason: 'Delivered', messageId: 're_1' },
    ]);
    expect(parseResendEvent({ type: 'email.delivery_delayed', data: { to: ['a@x.co'] } })[0].kind).toBe('deferred');
  });
});
