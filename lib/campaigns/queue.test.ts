import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    broadcast: { updateMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    broadcastRecipient: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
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
const sendingStopped = vi.fn();
vi.mock('@/lib/deliverability/sending-stop', () => ({ sendingStopped: () => sendingStopped() }));
const checkCampaignHealth = vi.fn();
vi.mock('@/lib/deliverability/campaign-guard', () => ({ checkCampaignHealth: (...a: unknown[]) => checkCampaignHealth(...a) }));

import { db } from '@/lib/db';
import { processCampaign, processDueCampaigns } from './queue';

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
