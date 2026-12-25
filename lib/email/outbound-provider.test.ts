import { describe, expect, it, vi } from 'vitest';

const create = vi.fn(async () => ({ id: 'log1' }));
vi.mock('@/lib/db', () => ({ db: { emailLog: { create: (...a: unknown[]) => (create as any)(...a) } } }));

import { prismaDeliveryLog } from './outbound';

describe('DeliveryLog.open', () => {
  it('stores the recipient inbox provider on the new EmailLog', async () => {
    await prismaDeliveryLog.open({ toEmail: 'Someone@Hotmail.co.uk', subject: 's', contactId: null, origin: { kind: 'CAMPAIGN', broadcastRecipientId: 'r1', broadcastId: 'b1' } });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ inboxProvider: 'outlook' }) }));
  });
});
