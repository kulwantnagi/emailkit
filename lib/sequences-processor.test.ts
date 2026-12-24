import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { sequenceSubscriber: { findMany: vi.fn(), updateMany: vi.fn() } } }));
vi.mock('@/lib/segments/audience', () => ({ SENDABLE_CONTACT: {} }));
vi.mock('@/lib/email/outbound', () => ({ openOutbox: vi.fn(), recipientFromContact: (c: any) => c }));
vi.mock('@/lib/rules-engine', () => ({ dispatchAutomationEvent: vi.fn() }));
const sendingStopped = vi.fn();
vi.mock('@/lib/deliverability/sending-stop', () => ({ sendingStopped: () => sendingStopped() }));

import { db } from '@/lib/db';
import { processDueSequences } from './sequences-processor';

beforeEach(() => vi.clearAllMocks());

describe('processDueSequences', () => {
  it('sequences do nothing while stopped', async () => {
    sendingStopped.mockResolvedValue({ stopped: true, reason: 'Bounce rate of 6.00% (limit 5.00%)' });
    const result = await processDueSequences(new Date());
    expect((db as any).sequenceSubscriber.findMany).not.toHaveBeenCalled();
    expect(result).toEqual({ processed: 0, successful: 0, failed: 0 });
  });
});
