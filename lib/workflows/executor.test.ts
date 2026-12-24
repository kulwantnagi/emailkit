import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: { workflowRun: { findUnique: vi.fn(), update: vi.fn() }, workflowLog: { create: vi.fn() } },
}));
vi.mock('@/lib/email/outbound', () => ({ openOutbox: vi.fn(), recipientFromContact: vi.fn() }));
const sendingStopped = vi.fn();
vi.mock('@/lib/deliverability/sending-stop', () => ({ sendingStopped: () => sendingStopped() }));

import { db } from '@/lib/db';
import { executeWorkflowRun } from './executor';

const mocked = db as any;
beforeEach(() => vi.clearAllMocks());

describe('executeWorkflowRun while sending is stopped', () => {
  it('holds the run at the email step, due again later, instead of failing it', async () => {
    sendingStopped.mockResolvedValue({ stopped: true, reason: 'r' });
    mocked.workflowRun.findUnique.mockResolvedValue({
      id: 'r1',
      workflowId: 'w1',
      contactId: 'c1',
      contact: { id: 'c1', email: 'a@x.co' },
      triggerPayload: { email: 'a@x.co' },
      currentPayload: null,
      workflow: { steps: [{ id: 's1', stepNumber: 1, stepType: 'ACTION', actionType: 'SEND_EMAIL', config: {} }] },
    });
    await executeWorkflowRun('r1', 1);
    const updates = mocked.workflowRun.update.mock.calls.map((c: any) => c[0].data);
    expect(updates.some((d: any) => d.status === 'FAILED')).toBe(false);
    expect(updates.at(-1)).toMatchObject({ status: 'PAUSED_DELAY', currentStepNumber: 1 });
    expect(updates.at(-1).resumeAt.getTime()).toBeGreaterThan(Date.now());
    expect(mocked.workflowLog.create).not.toHaveBeenCalled();
  });
});
