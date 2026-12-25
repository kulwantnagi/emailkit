import { describe, expect, it } from 'vitest';
import { isRetryableSendError, MAX_ATTEMPTS, RETRY_DELAYS_MIN } from './transient';

describe('isRetryableSendError', () => {
  it('Throttling is retried', () => {
    expect(isRetryableSendError({ type: 'Throttling' })).toBe(true);
    expect(isRetryableSendError({ type: 'TooManyRequestsException' })).toBe(true);
    expect(isRetryableSendError({ type: 'LimitExceededException' })).toBe(true);
  });

  it('4xx "Maximum sending rate exceeded" is retried', () => {
    expect(isRetryableSendError({ status: 400, message: 'Maximum sending rate exceeded.' })).toBe(true);
    expect(isRetryableSendError({ status: 421, message: 'Request throttled by upstream' })).toBe(true);
    expect(isRetryableSendError({ status: 400, message: 'Too many requests' })).toBe(true);
  });

  it('a message alone, with no 4xx status, is not enough', () => {
    expect(isRetryableSendError({ message: 'Maximum sending rate exceeded.' })).toBe(false);
  });

  it('5xx with "throttled" in the body is final', () => {
    expect(isRetryableSendError({ status: 503, message: 'upstream throttled' })).toBe(false);
    expect(isRetryableSendError({ status: 500, message: 'Maximum sending rate exceeded' })).toBe(false);
  });

  it('recipient address containing "throttle" does not make it retryable', () => {
    expect(isRetryableSendError({ status: 400, message: 'Address throttle@example.com is not valid' })).toBe(false);
    expect(isRetryableSendError({ status: 400, message: 'Invalid <rate.exceeded@x.co> mailbox' })).toBe(false);
  });

  it('429 is retried', () => {
    expect(isRetryableSendError({ status: 429 })).toBe(true);
  });

  it('5xx is final, Throttling is retried', () => {
    expect(isRetryableSendError({ status: 500 })).toBe(false);
    expect(isRetryableSendError({ status: 503 })).toBe(false);
    expect(isRetryableSendError({ status: 500, type: 'Throttling' })).toBe(true);
  });

  it('timeout is final', () => {
    expect(isRetryableSendError({ message: 'The operation was aborted: timeout' })).toBe(false);
    expect(isRetryableSendError({ code: 'ETIMEDOUT', message: 'connect ETIMEDOUT' })).toBe(false);
  });

  it('a refused connection is retried, other errors are final', () => {
    expect(isRetryableSendError({ code: 'ECONNREFUSED' })).toBe(true);
    expect(isRetryableSendError({ code: 'ECONNRESET' })).toBe(false);
    expect(isRetryableSendError({ status: 400, type: 'MessageRejected', message: 'Email address is not verified.' })).toBe(false);
    expect(isRetryableSendError({})).toBe(false);
  });

  it('keeps the delay schedule', () => {
    expect(RETRY_DELAYS_MIN).toEqual([1, 5, 15]);
    expect(MAX_ATTEMPTS).toBe(3);
  });
});
