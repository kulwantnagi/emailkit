import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    broadcast: { updateMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    broadcastRecipient: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn() },
    contact: { findMany: vi.fn() },
    emailLog: { findFirst: vi.fn() },
  },
}));
vi.mock('@/lib/email/delivery', () => ({ getEmailSettings: vi.fn() }));
vi.mock('@/lib/email/outbound', () => ({ openOutbox: vi.fn(), recipientFromContact: (c: any) => c }));
vi.mock('@/lib/segments/audience', () => ({
  audienceWhere: vi.fn().mockResolvedValue({}),
  AudienceError: class AudienceError extends Error {},
  SENDABLE_CONTACT: {},
}));
const suppressedAmong = vi.fn();
vi.mock('@/lib/contacts/suppression', () => ({ suppressedAmong: (...a: unknown[]) => suppressedAmong(...a) }));
const sendingStopped = vi.fn();
vi.mock('@/lib/deliverability/sending-stop', () => ({ sendingStopped: () => sendingStopped() }));
const checkCampaignHealth = vi.fn();
vi.mock('@/lib/deliverability/campaign-guard', () => ({ checkCampaignHealth: (...a: unknown[]) => checkCampaignHealth(...a) }));

const getSesAccount = vi.fn();
vi.mock('@/lib/email/ses-account', () => ({ getSesAccount: (...a: unknown[]) => getSesAccount(...a) }));

import { db } from '@/lib/db';
import { configuredBatchSize, planCampaignBatch, processCampaign, processDueCampaigns } from './queue';

const mocked = db as any;
const contacts = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${from + i}`, email: `c${from + i}@x.co` }));
const outbox = { deliver: vi.fn() } as any;
const budget = () => ({ remaining: 100, deadline: Date.now() + 60_000 });
const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b);

// A one-row stand-in for the Broadcast table: understands the where clauses the queue uses.
let row: { status: string; lockedUntil: Date | null; deliveredCount: number; failedCount: number };
const matches = (where: any) => {
  if (where.status !== undefined && where.status !== row.status) return false;
  if ('lockedUntil' in where && !(typeof where.lockedUntil === 'object' && where.lockedUntil && !(where.lockedUntil instanceof Date)) && !same(where.lockedUntil, row.lockedUntil)) return false;
  if (where.OR) {
    const free = row.lockedUntil === null || row.lockedUntil.getTime() < Date.now();
    if (!free) return false;
  }
  return true;
};

beforeEach(() => {
  vi.clearAllMocks();
  row = { status: 'SENDING', lockedUntil: null, deliveredCount: 0, failedCount: 0 };
  mocked.broadcast.updateMany.mockImplementation(async ({ where, data }: any) => {
    if (!matches(where)) return { count: 0 };
    if ('lockedUntil' in data) row.lockedUntil = data.lockedUntil;
    return { count: 1 };
  });
  mocked.broadcast.findUnique.mockImplementation(async () => ({
    id: 'b1', subject: 's', htmlContent: 'h', senderName: null, senderEmail: null,
    audienceType: 'ALL', targetTags: '[]', segmentId: null, filterConfig: null, isResend: false, resendParentId: null,
    ...row,
  }));
  mocked.broadcast.update.mockImplementation(async ({ data }: any) => {
    if (data.status) row.status = data.status;
    return {};
  });
  mocked.broadcastRecipient.findMany.mockResolvedValue([]);
  mocked.broadcastRecipient.findFirst.mockResolvedValue(null);
  mocked.broadcastRecipient.create.mockImplementation(async () => ({ id: 'r' }));
  mocked.broadcastRecipient.update.mockResolvedValue({});
  mocked.broadcastRecipient.count.mockResolvedValue(0);
  suppressedAmong.mockResolvedValue(new Map());
  checkCampaignHealth.mockResolvedValue(null);
  outbox.deliver.mockResolvedValue({ ok: true });
});

describe('processCampaign health check', () => {
  it('checks before each page and stops sending once the campaign is paused', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 25)).mockResolvedValue(contacts(26, 25));
    checkCampaignHealth.mockImplementation(async () => {
      if (checkCampaignHealth.mock.calls.length >= 2) {
        row.status = 'PAUSED';
        return { level: 'pause' };
      }
      return null;
    });

    const result = await processCampaign('b1', budget(), outbox);

    expect(checkCampaignHealth).toHaveBeenCalledTimes(2);
    expect(outbox.deliver).toHaveBeenCalledTimes(25);
    expect(result).toMatchObject({ sent: 25, finished: false });
    // The closing update records progress but never touches the status.
    const closing = mocked.broadcast.update.mock.calls.at(-1)[0];
    expect(closing.data).not.toHaveProperty('status');
    expect(row.status).toBe('PAUSED');
    expect(row.lockedUntil).toBeNull(); // its own lock is released
  });

  it('does not mark a campaign that was paused while its last page went out as SENT', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 3)); // short page: the end of the list
    outbox.deliver.mockImplementation(async () => {
      row.status = 'PAUSED'; // a bounce webhook pauses it mid-page
      return { ok: true };
    });

    await processCampaign('b1', budget(), outbox);

    expect(row.status).toBe('PAUSED');
  });
});

describe('processCampaign lock ownership', () => {
  it('stops when the campaign was paused, resumed and claimed by another run, without sending the same contact twice', async () => {
    const pages = [contacts(1, 25), contacts(26, 25)];
    mocked.contact.findMany.mockImplementation(async () => pages.shift() ?? []);
    const other = new Date(Date.now() + 999_000);
    checkCampaignHealth.mockImplementation(async () => {
      if (checkCampaignHealth.mock.calls.length === 2) {
        // pause -> resume (the lock is left alone) -> the lock lapses -> batch B claims it
        row.status = 'PAUSED';
        row.status = 'SENDING';
        row.lockedUntil = other;
      }
      return null;
    });

    const result = await processCampaign('b1', budget(), outbox);

    expect(result).toMatchObject({ sent: 25, finished: false });
    const delivered = outbox.deliver.mock.calls.map((c: any[]) => c[0].email);
    expect(delivered).toHaveLength(25);
    expect(new Set(delivered).size).toBe(25);
    // A's cleanup must not release B's lock.
    expect(row.lockedUntil).toBe(other);
  });

  it('does nothing when it cannot claim the campaign', async () => {
    row.lockedUntil = new Date(Date.now() + 60_000);
    expect(await processCampaign('b1', budget(), outbox)).toEqual({ sent: 0, failed: 0, finished: false });
    expect(outbox.deliver).not.toHaveBeenCalled();
  });
});

describe('processDueCampaigns while sending is stopped', () => {
  it('does nothing: no scheduled campaign starts and no batch goes out', async () => {
    sendingStopped.mockResolvedValue({ stopped: true, reason: 'r' });
    const result = await processDueCampaigns(new Date());
    expect(mocked.broadcast.updateMany).not.toHaveBeenCalled();
    expect(result).toEqual({ started: 0, campaigns: 0, sent: 0, failed: 0 });
  });
});

describe('processCampaign retries', () => {
  const updatesFor = (id: string) =>
    mocked.broadcastRecipient.update.mock.calls.filter((c: any[]) => c[0].where.id === id).map((c: any[]) => c[0].data);
  const retryRow = (id: string, attempts: number, contact: any) => ({ id, attempts, contactId: contact.id, email: contact.email });
  // RETRY rows are asked for by status; the stranded-row lookup asks for PENDING.
  const dueRetryRows = (rows: any[]) =>
    mocked.broadcastRecipient.findMany.mockImplementation(async ({ where }: any) => (where.status === 'RETRY' ? rows : []));

  it('retryable failure becomes RETRY and stops the batch', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 3));
    mocked.broadcastRecipient.create.mockResolvedValue({ id: 'r1' });
    outbox.deliver.mockResolvedValueOnce({ ok: false, retryable: true, error: 'Amazon SES Throttling: slow down' });

    const before = Date.now();
    const result = await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver).toHaveBeenCalledTimes(1);
    expect(updatesFor('r1')).toEqual([
      expect.objectContaining({ status: 'RETRY', attempts: 1, error: 'Amazon SES Throttling: slow down' }),
    ]);
    const due = updatesFor('r1')[0].nextAttemptAt.getTime();
    expect(due).toBeGreaterThanOrEqual(before + 60_000);
    expect(due).toBeLessThanOrEqual(Date.now() + 60_000);
    expect(result).toEqual({ sent: 0, failed: 0, finished: false });
    expect(row.status).toBe('SENDING');
    expect(row.lockedUntil).toBeNull(); // the lock is still released
  });

  it('the second retry waits five minutes', async () => {
    dueRetryRows([retryRow('r9', 1, { id: 'c9', email: 'c9@x.co' })]);
    mocked.contact.findMany.mockImplementation(async (a: any) => (a.orderBy ? [] : [{ id: 'c9', email: 'c9@x.co' }]));
    outbox.deliver.mockResolvedValueOnce({ ok: false, retryable: true, error: 'throttled' });

    const before = Date.now();
    await processCampaign('b1', budget(), outbox);

    const last = updatesFor('r9').at(-1);
    expect(last).toMatchObject({ status: 'RETRY', attempts: 2 });
    expect(last.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(before + 5 * 60_000);
  });

  it('third retryable failure is FAILED', async () => {
    dueRetryRows([retryRow('r9', 2, { id: 'c9', email: 'c9@x.co' })]);
    mocked.contact.findMany.mockImplementation(async (a: any) => (a.orderBy ? [] : [{ id: 'c9', email: 'c9@x.co' }]));
    outbox.deliver.mockResolvedValueOnce({ ok: false, retryable: true, error: 'throttled' });

    const result = await processCampaign('b1', budget(), outbox);

    expect(updatesFor('r9').at(-1)).toMatchObject({ status: 'FAILED', error: 'throttled' });
    expect(result.failed).toBe(1);
    expect(mocked.broadcast.update.mock.calls.at(-1)[0].data.failedCount).toEqual({ increment: 1 });
  });

  it('a final failure is not retried', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 2));
    mocked.broadcastRecipient.create.mockResolvedValueOnce({ id: 'r1' }).mockResolvedValueOnce({ id: 'r2' });
    outbox.deliver.mockResolvedValueOnce({ ok: false, retryable: false, error: 'Amazon SES MessageRejected' });

    const result = await processCampaign('b1', budget(), outbox);

    expect(updatesFor('r1')).toEqual([expect.objectContaining({ status: 'FAILED' })]);
    expect(outbox.deliver).toHaveBeenCalledTimes(2); // the batch carries on
    expect(result.failed).toBe(1);
  });

  it('due RETRY rows are sent first', async () => {
    dueRetryRows([retryRow('rr', 1, { id: 'c0', email: 'retry@x.co' })]);
    mocked.contact.findMany.mockImplementation(async (a: any) =>
      a.orderBy ? (mocked.contact.findMany.mock.calls.filter((c: any[]) => c[0].orderBy).length === 1 ? contacts(1, 2) : []) : [{ id: 'c0', email: 'retry@x.co' }]
    );

    const result = await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver.mock.calls.map((c: any[]) => c[0].email)).toEqual(['retry@x.co', 'c1@x.co', 'c2@x.co']);
    expect(mocked.broadcastRecipient.findMany.mock.calls.some((c: any[]) => {
      const w = c[0].where;
      return w.status === 'RETRY' && w.nextAttemptAt?.lte instanceof Date && c[0].take === 25 && c[0].orderBy?.nextAttemptAt === 'asc';
    })).toBe(true);
    // Marked PENDING before it goes out, so a crash mid-send is handled by the stranded-row rule, never resent.
    expect(updatesFor('rr')[0]).toMatchObject({ status: 'PENDING' });
    expect(updatesFor('rr').at(-1)).toMatchObject({ status: 'DELIVERED' });
    expect(result.sent).toBe(3);
  });

  it('due RETRY rows are not sent when the health check pauses the campaign', async () => {
    dueRetryRows([retryRow('rr', 1, { id: 'c0', email: 'c0@x.co' })]);
    mocked.contact.findMany.mockImplementation(async (a: any) => (a.orderBy ? [] : [{ id: 'c0', email: 'c0@x.co' }]));
    checkCampaignHealth.mockImplementation(async () => {
      row.status = 'PAUSED';
      return { level: 'pause' };
    });

    await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver).not.toHaveBeenCalled();
    expect(updatesFor('rr')).toEqual([]); // still RETRY, picked up after a resume
  });

  it('stranded row for an unsubscribed contact is not sent', async () => {
    const stranded = { id: 'sr', contactId: 'c0', contact: { id: 'c0', email: 'gone@x.co' } };
    mocked.broadcastRecipient.findMany.mockImplementation(async ({ where }: any) => (where.status === 'PENDING' ? [stranded] : []));
    mocked.contact.findMany.mockImplementation(async () => []); // no longer sendable
    const result = await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver).not.toHaveBeenCalled();
    expect(updatesFor('sr')).toEqual([{ status: 'FAILED', error: 'No longer subscribed when resumed' }]);
    expect(result.failed).toBe(1);
  });

  it('stranded row for a suppressed address is not sent, one still sendable is', async () => {
    const rows = [
      { id: 'a', contactId: 'c1', contact: { id: 'c1', email: 'Bad@x.co' } },
      { id: 'b', contactId: 'c2', contact: { id: 'c2', email: 'ok@x.co' } },
    ];
    mocked.broadcastRecipient.findMany.mockImplementation(async ({ where }: any) => (where.status === 'PENDING' ? rows : []));
    mocked.contact.findMany.mockImplementation(async (a: any) => (a.orderBy ? [] : rows.map((r) => r.contact)));
    suppressedAmong.mockResolvedValue(new Map([['bad@x.co', 'COMPLAINT']]));
    await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver.mock.calls.map((c: any[]) => c[0].email)).toEqual(['ok@x.co']);
    expect(updatesFor('a')).toEqual([{ status: 'FAILED', error: 'No longer subscribed when resumed' }]);
  });

  it('a stranded row with an email log is still failed and never resent', async () => {
    const stranded = { id: 'sr', contactId: 'c0', contact: { id: 'c0', email: 'c0@x.co' } };
    mocked.broadcastRecipient.findMany.mockImplementation(async ({ where }: any) => (where.status === 'PENDING' ? [stranded] : []));
    mocked.emailLog.findFirst.mockResolvedValue({ id: 'log' });
    mocked.contact.findMany.mockImplementation(async (a: any) => (a.orderBy ? [] : [stranded.contact]));
    await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver).not.toHaveBeenCalled();
    expect(updatesFor('sr')[0].error).toMatch(/Interrupted/);
    mocked.emailLog.findFirst.mockReset();
  });

  it('RETRY row for an unsubscribed contact is not sent', async () => {
    dueRetryRows([retryRow('rr', 1, { id: 'c0', email: 'gone@x.co' })]);
    mocked.contact.findMany.mockImplementation(async (a: any) => (a.orderBy ? [] : [])); // no longer sendable
    const result = await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver).not.toHaveBeenCalled();
    expect(updatesFor('rr')).toEqual([{ status: 'FAILED', error: 'No longer subscribed when retried' }]);
    expect(result.failed).toBe(1);
  });

  it('RETRY row for a suppressed address is not sent', async () => {
    dueRetryRows([retryRow('rr', 1, { id: 'c0', email: 'Bounced@x.co' })]);
    mocked.contact.findMany.mockImplementation(async (a: any) => (a.orderBy ? [] : [{ id: 'c0', email: 'Bounced@x.co' }]));
    suppressedAmong.mockResolvedValue(new Map([['bounced@x.co', 'BOUNCED']]));

    await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver).not.toHaveBeenCalled();
    expect(updatesFor('rr')).toEqual([{ status: 'FAILED', error: 'No longer subscribed when retried' }]);
  });

  it('a throttled retry stops the batch before any new contact', async () => {
    dueRetryRows([retryRow('rr', 0, { id: 'c0', email: 'c0@x.co' })]);
    mocked.contact.findMany.mockImplementation(async (a: any) => (a.orderBy ? contacts(1, 5) : [{ id: 'c0', email: 'c0@x.co' }]));
    outbox.deliver.mockResolvedValueOnce({ ok: false, retryable: true, error: 'throttled' });

    await processCampaign('b1', budget(), outbox);

    expect(outbox.deliver).toHaveBeenCalledTimes(1);
  });

  it('campaign with RETRY rows is not finished', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 3)); // short page: the end of the list
    mocked.broadcastRecipient.count.mockResolvedValue(2);

    const result = await processCampaign('b1', budget(), outbox);

    expect(result).toMatchObject({ sent: 3, finished: false });
    expect(row.status).toBe('SENDING');
    expect(mocked.broadcastRecipient.count).toHaveBeenCalledWith({ where: { broadcastId: 'b1', status: 'RETRY' } });
  });

  it('a campaign with no RETRY rows left finishes', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 3));
    const result = await processCampaign('b1', budget(), outbox);
    expect(result.finished).toBe(true);
    expect(row.status).toBe('SENT');
  });
});

describe('processCampaign spacing', () => {
  it('spacing sleeps between sends, not after the last', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 3));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const result = await processCampaign('b1', { remaining: 3, deadline: Date.now() + 60_000, spacingMs: 72 }, outbox, { sleep });
    expect(result.sent).toBe(3);
    expect(outbox.deliver).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(72);
  });

  it('does not sleep with no spacing', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 3));
    const sleep = vi.fn().mockResolvedValue(undefined);
    await processCampaign('b1', { remaining: 3, deadline: Date.now() + 60_000 }, outbox, { sleep });
    expect(sleep).not.toHaveBeenCalled();
  });

  it('stops instead of sleeping past the deadline', async () => {
    mocked.contact.findMany.mockResolvedValueOnce(contacts(1, 3));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const result = await processCampaign('b1', { remaining: 3, deadline: Date.now() + 50, spacingMs: 72 }, outbox, { sleep });
    expect(result.sent).toBe(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe('planCampaignBatch', () => {
  it('reads the SES account once and plans from it', async () => {
    const { getEmailSettings } = await import('@/lib/email/delivery');
    (getEmailSettings as any).mockResolvedValue({
      provider: 'SES', sendBatchSize: 0, sesAccessKeyId: 'k', sesSecretAccessKey: 's', sesRegion: 'us-east-1', sesConfigurationSet: null,
    });
    getSesAccount.mockResolvedValue({ maxSendRate: 14, max24HourSend: 50000, sentLast24Hours: 800 });
    expect(await planCampaignBatch(40)).toEqual({ size: 448, spacingMs: 72 });
    expect(getSesAccount).toHaveBeenCalledTimes(1);
    expect(await configuredBatchSize()).toBe(448);
  });

  it('does not call SES when a size is configured', async () => {
    const { getEmailSettings } = await import('@/lib/email/delivery');
    (getEmailSettings as any).mockResolvedValue({ provider: 'SES', sendBatchSize: 120 });
    expect(await planCampaignBatch(40)).toEqual({ size: 120, spacingMs: 0 });
    expect(getSesAccount).not.toHaveBeenCalled();
  });

  it('falls back to 40 when SES refuses', async () => {
    const { getEmailSettings } = await import('@/lib/email/delivery');
    (getEmailSettings as any).mockResolvedValue({ provider: 'SES', sendBatchSize: 0, sesRegion: 'us-east-1' });
    getSesAccount.mockResolvedValue({ error: 'denied' });
    expect(await planCampaignBatch(40)).toEqual({ size: 40, spacingMs: 0 });
  });
});
