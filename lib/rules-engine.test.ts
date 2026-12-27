import { beforeEach, describe, expect, it, vi } from 'vitest';

const subscribers = vi.hoisted(() => ({ row: null as any, upsert: vi.fn() }));
vi.mock('@/lib/db', () => ({
  db: {
    automationRule: {
      findMany: vi.fn(async () => [
        { id: 'r1', name: 'r', triggerConfig: {}, actionType: 'SUBSCRIBE_SEQUENCE', actionConfig: { sequenceId: 's1' } },
      ]),
      update: vi.fn(),
    },
    sequence: { findUnique: vi.fn(async () => ({ id: 's1', emails: [{ delayDays: 0, delayHours: 0 }] })) },
    sequenceSubscriber: { findUnique: vi.fn(async () => subscribers.row), upsert: subscribers.upsert },
  },
}));
vi.mock('@/lib/contacts/intake', () => ({ contactIntake: {} }));

import { dispatchAutomationEvent } from './rules-engine';

const run = () => dispatchAutomationEvent({ type: 'LINK_CLICKED', contactId: 'c1' });

describe('SUBSCRIBE_SEQUENCE', () => {
  beforeEach(() => subscribers.upsert.mockClear());

  it('leaves a contact who is in the sequence, or has finished it, alone', async () => {
    for (const status of ['ACTIVE', 'COMPLETED']) {
      subscribers.row = { status, currentStep: 2 };
      await run();
    }
    expect(subscribers.upsert).not.toHaveBeenCalled();
  });

  it('starts a new contact, or one who left, at the first step', async () => {
    for (const row of [null, { status: 'UNSUBSCRIBED', currentStep: 2 }]) {
      subscribers.row = row;
      await run();
    }
    expect(subscribers.upsert).toHaveBeenCalledTimes(2);
    expect(subscribers.upsert.mock.calls[1][0].update).toMatchObject({ status: 'ACTIVE', currentStep: 0 });
  });
});
