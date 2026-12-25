import { describe, expect, it, vi } from 'vitest';

// The webhook path through to the alert: only the database and the mail sender are stand-ins.
const store = vi.hoisted(() => {
  const logs: any[] = [];
  const alerts: any[] = [];
  const db = {
    contact: { updateMany: vi.fn() },
    emailLog: {
      findFirst: async ({ where }: any) => logs.find((l) => l.toEmail === where.toEmail) ?? null,
      updateMany: async ({ where, data }: any) => {
        const hit = logs.filter((l) => l.id === where.id && l.bouncedAt === where.bouncedAt);
        hit.forEach((l) => Object.assign(l, data));
        return { count: hit.length };
      },
      count: async () => 1,
      findMany: async ({ where }: any) =>
        logs.filter((l) => l.bounceKind === where.bounceKind && l.bouncedAt !== null && l.bouncedAt >= where.bouncedAt.gte),
    },
    deliverabilityAlert: {
      findUnique: async ({ where }: any) => alerts.find((a) => a.key === where.key) ?? null,
      create: async ({ data }: any) => void alerts.push({ resolvedAt: null, ...data }),
      updateMany: async () => ({ count: 0 }),
    },
    user: { findMany: async () => [] },
  };
  return { logs, alerts, db };
});
vi.mock('@/lib/db', () => ({ db: store.db }));
vi.mock('@/lib/contacts/suppression', () => ({ suppress: vi.fn() }));
vi.mock('@/lib/email/delivery', () => ({ sendEmail: vi.fn() }));

import { recordDeliveryEvent } from './bounces';

describe('blocklist bounces from the webhook', () => {
  it('a blocklist bounce still raises the blocklist alert at 3 domains', async () => {
    const emails = ['a@one.com', 'b@two.com', 'c@three.com'];
    emails.forEach((toEmail, i) => store.logs.push({ id: `l${i}`, toEmail, origin: null, originId: null, bouncedAt: null }));

    for (const [i, email] of emails.entries()) {
      expect(store.alerts).toHaveLength(0);
      await recordDeliveryEvent({ email, kind: i ? 'hard_bounce' : 'soft_bounce', reason: '554 blocked using zen.spamhaus.org' });
    }

    expect(store.alerts).toHaveLength(1);
    expect(store.alerts[0]).toMatchObject({ kind: 'blocklist', message: expect.stringContaining('listed on spamhaus') });
    expect(store.db.contact.updateMany).not.toHaveBeenCalled();
  });
});
