import { beforeAll, describe, expect, it } from 'vitest';
import { createSessionToken, verifySessionToken } from '@/lib/auth/session';
import { createUnsubscribeFeedbackToken, verifyUnsubscribeFeedbackToken } from './unsubscribe-token';

beforeAll(() => {
  process.env.AUTH_SECRET = 'test-secret-for-unsubscribe-token';
});

describe('unsubscribe feedback token', () => {
  it('round-trips the contact id', async () => {
    const token = await createUnsubscribeFeedbackToken('contact_1');
    expect(await verifyUnsubscribeFeedbackToken(token)).toBe('contact_1');
  });

  it('rejects missing, malformed and tampered tokens', async () => {
    const token = await createUnsubscribeFeedbackToken('contact_1');
    expect(await verifyUnsubscribeFeedbackToken(undefined)).toBeNull();
    expect(await verifyUnsubscribeFeedbackToken('')).toBeNull();
    expect(await verifyUnsubscribeFeedbackToken('not.a.token')).toBeNull();
    expect(await verifyUnsubscribeFeedbackToken(token.slice(0, -2) + 'xx')).toBeNull();
  });

  it('is not interchangeable with a sign-in session token', async () => {
    const session = await createSessionToken({ userId: 'u1', email: 'a@b.co', role: 'admin' });
    expect(await verifyUnsubscribeFeedbackToken(session)).toBeNull();

    const feedback = await createUnsubscribeFeedbackToken('contact_1');
    const asSession = await verifySessionToken(feedback);
    expect(asSession?.userId).toBeUndefined();
  });
});
