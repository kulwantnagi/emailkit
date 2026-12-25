import type { SesAccount } from '@/lib/email/ses-account';

/** How many emails one tick sends, and how long to wait between sends. */

export const DEFAULT_BATCH_SIZE = 40;
export const MAX_CONFIGURED_BATCH = 500;
export const MAX_AUTOMATIC_BATCH = 2000;
/** Leaves room for the other sends sharing the account's rate. Batch size and spacing both use it. */
const RATE_SHARE = 0.8;

/** Why an Automatic batch is 0: shown on the Delivery page and returned by the tick. */
export const QUOTA_USED_UP =
  'Amazon SES daily sending quota is used up. Campaigns wait and carry on as the 24-hour window frees up.';

export interface BatchPlan {
  size: number;
  spacingMs: number;
  /** Set when nothing can be sent right now, in plain words. */
  reason?: string;
}

export type SesLimits = { maxSendRate: number; remaining24h: number } | { error: string };

export interface PlanInput {
  /** Saved batch size. 0 means Automatic. */
  configured: number;
  provider: string;
  ses?: SesLimits;
  /** Length of the tick's send window, in seconds. */
  windowSeconds: number;
}

/** The numbers planBatch needs, from what SES said. Max24HourSend of -1 means unlimited. */
export function sesLimitsFrom(account: SesAccount | { error: string }): SesLimits {
  if ('error' in account) return account;
  if (![account.maxSendRate, account.max24HourSend, account.sentLast24Hours].every(Number.isFinite)) {
    return { error: 'Amazon SES returned an unreadable send quota.' };
  }
  const remaining24h = account.max24HourSend < 0 ? Infinity : Math.max(0, account.max24HourSend - account.sentLast24Hours);
  return { maxSendRate: account.maxSendRate, remaining24h };
}

export function planBatch(input: PlanInput): BatchPlan {
  const configured = Number(input.configured);
  if (Number.isFinite(configured) && configured >= 1) {
    return { size: Math.min(Math.floor(configured), MAX_CONFIGURED_BATCH), spacingMs: 0 };
  }

  const ses = input.ses;
  if (input.provider === 'SES' && ses && !('error' in ses) && ses.maxSendRate > 0 && Number.isFinite(ses.maxSendRate)) {
    if (Number.isNaN(ses.remaining24h)) return { size: DEFAULT_BATCH_SIZE, spacingMs: 0 };
    if (ses.remaining24h <= 0) return { size: 0, spacingMs: 0, reason: QUOTA_USED_UP };
    const byRate = Math.max(1, Math.floor(ses.maxSendRate * input.windowSeconds * RATE_SHARE));
    return {
      size: Math.min(byRate, ses.remaining24h, MAX_AUTOMATIC_BATCH),
      spacingMs: Math.ceil(1000 / (ses.maxSendRate * RATE_SHARE)),
    };
  }
  return { size: DEFAULT_BATCH_SIZE, spacingMs: 0 };
}
