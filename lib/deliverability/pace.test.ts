import { describe, expect, it } from 'vitest';
import { planBatch, QUOTA_USED_UP, sesLimitsFrom } from './pace';

describe('planBatch', () => {
  it('14/s for 40 s gives 448 at 90 ms: size and spacing both use 80% of the rate', () => {
    expect(
      planBatch({ configured: 0, provider: 'SES', ses: { maxSendRate: 14, remaining24h: 50_000 }, windowSeconds: 40 })
    ).toEqual({ size: 448, spacingMs: 90 });
  });

  it('spacing at 1/s is 1250 ms', () => {
    expect(planBatch({ configured: 0, provider: 'SES', ses: { maxSendRate: 1, remaining24h: 500 }, windowSeconds: 40 }).spacingMs).toBe(1250);
  });

  it('remaining quota caps the batch', () => {
    expect(
      planBatch({ configured: 0, provider: 'SES', ses: { maxSendRate: 14, remaining24h: 100 }, windowSeconds: 40 }).size
    ).toBe(100);
  });

  it('zero remaining quota gives size 0, with the reason', () => {
    const plan = planBatch({ configured: 0, provider: 'SES', ses: { maxSendRate: 14, remaining24h: 0 }, windowSeconds: 40 });
    expect(plan.size).toBe(0);
    expect(plan.reason).toBe(QUOTA_USED_UP);
  });

  it('gives no reason when it can send', () => {
    const plan = planBatch({ configured: 0, provider: 'SES', ses: { maxSendRate: 14, remaining24h: 10 }, windowSeconds: 40 });
    expect(plan).not.toHaveProperty('reason');
  });

  it('caps an automatic batch at 2000', () => {
    expect(
      planBatch({ configured: 0, provider: 'SES', ses: { maxSendRate: 500, remaining24h: 1_000_000 }, windowSeconds: 40 })
    ).toEqual({ size: 2000, spacingMs: 3 });
  });

  it('SES error falls back to 40', () => {
    expect(planBatch({ configured: 0, provider: 'SES', ses: { error: 'denied' }, windowSeconds: 40 })).toEqual({ size: 40, spacingMs: 0 });
  });

  it('no SES data falls back to 40', () => {
    expect(planBatch({ configured: 0, provider: 'SES', windowSeconds: 40 })).toEqual({ size: 40, spacingMs: 0 });
  });

  it('other providers treat 0 as 40', () => {
    expect(planBatch({ configured: 0, provider: 'RESEND', ses: { maxSendRate: 14, remaining24h: 5000 }, windowSeconds: 40 })).toEqual({ size: 40, spacingMs: 0 });
  });

  it('configured 120 is kept', () => {
    expect(planBatch({ configured: 120, provider: 'SES', windowSeconds: 40 })).toEqual({ size: 120, spacingMs: 0 });
  });

  it('configured value ignores SES data', () => {
    expect(
      planBatch({ configured: 120, provider: 'SES', ses: { maxSendRate: 1, remaining24h: 5 }, windowSeconds: 40 })
    ).toEqual({ size: 120, spacingMs: 0 });
  });

  it('caps a configured value at 500', () => {
    expect(planBatch({ configured: 900, provider: 'SES', windowSeconds: 40 }).size).toBe(500);
  });
});

describe('sesLimitsFrom', () => {
  const account = { maxSendRate: 14, max24HourSend: 50_000, sentLast24Hours: 800, productionAccess: true, enforcementStatus: 'HEALTHY', sendingEnabled: true };

  it('works out what is left today', () => {
    expect(sesLimitsFrom(account)).toEqual({ maxSendRate: 14, remaining24h: 49_200 });
  });

  it('Max24HourSend -1 is unlimited', () => {
    const limits = sesLimitsFrom({ ...account, max24HourSend: -1 }) as { remaining24h: number };
    expect(limits.remaining24h).toBe(Infinity);
    expect(planBatch({ configured: 0, provider: 'SES', ses: limits as any, windowSeconds: 40 }).size).toBe(448);
  });

  it('never goes below zero', () => {
    expect(sesLimitsFrom({ ...account, sentLast24Hours: 60_000 })).toEqual({ maxSendRate: 14, remaining24h: 0 });
  });

  it('passes an error through', () => {
    expect(sesLimitsFrom({ error: 'nope' })).toEqual({ error: 'nope' });
  });
});

describe('NaN safety', () => {
  it('planBatch never returns NaN', () => {
    const bad = [NaN, Infinity, -Infinity, undefined as any];
    for (const rate of bad) for (const rem of [NaN, 0, 100, Infinity]) {
      const plan = planBatch({ configured: 0, provider: 'SES', ses: { maxSendRate: rate, remaining24h: rem }, windowSeconds: 40 });
      expect(Number.isNaN(plan.size)).toBe(false);
      expect(Number.isNaN(plan.spacingMs)).toBe(false);
      expect(Number.isFinite(plan.size)).toBe(true);
    }
    const nan = planBatch({ configured: 0, provider: 'SES', ses: { maxSendRate: 14, remaining24h: NaN }, windowSeconds: 40 });
    expect(nan).toEqual({ size: 40, spacingMs: 0 });
  });

  it('sesLimitsFrom treats a non-finite quota as an error', () => {
    const a = { maxSendRate: 14, max24HourSend: NaN, sentLast24Hours: 0, productionAccess: true, enforcementStatus: '', sendingEnabled: true };
    expect(sesLimitsFrom(a)).toEqual({ error: expect.any(String) });
  });
});
