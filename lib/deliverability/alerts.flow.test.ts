import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// The resume route and the sending-stop lift against the real alerts module (only the db and the mailer are fakes).
vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: vi.fn(async () => ({ user: { id: 'u1', email: 'a@x.co', role: 'admin' } })) }));
vi.mock('@/lib/audit/audit-logger', () => ({ logAuditEvent: vi.fn() }));
vi.mock('@/lib/email/delivery', () => ({ sendEmail: vi.fn(async () => ({ ok: true, provider: 'SMTP' })) }));
const rows = vi.hoisted(() => ({ list: [] as any[] }));
vi.mock('@/lib/db', () => ({
  db: {
    broadcast: { updateMany: vi.fn(async () => ({ count: 1 })), findUnique: vi.fn(async () => null), count: vi.fn(async () => 0) },
    emailSetting: { updateMany: vi.fn(async () => ({ count: 1 })), findUnique: vi.fn(async () => null) },
    user: { findMany: vi.fn(async () => [{ email: 'owner@x.co' }]) },
    deliverabilityAlert: {
      findUnique: vi.fn(async ({ where }: any) => rows.list.find((r) => r.key === where.key) ?? null),
      create: vi.fn(async ({ data }: any) => { rows.list.push({ resolvedAt: null, emailedAt: null, ...data }); }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const hit = rows.list.filter(
          (r) => r.key === where.key && (!('resolvedAt' in where) || (where.resolvedAt === null ? r.resolvedAt === null : r.resolvedAt !== null))
        );
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      }),
    },
  },
}));

import { raiseAlert } from './alerts';
import { liftSendingStop } from './sending-stop';
import { POST as resume } from '@/app/api/campaigns/[id]/resume/route';

const open = (key: string) => rows.list.find((r) => r.key === key)?.resolvedAt === null;
beforeEach(() => { rows.list = []; vi.spyOn(console, 'error').mockImplementation(() => {}); });

describe('alerts end to end', () => {
  it('resuming a campaign resolves its alert', async () => {
    await raiseAlert('campaign_paused', 'campaign_paused:c1', 'Campaign paused');
    await raiseAlert('campaign_paused', 'campaign_paused:c2', 'Other paused');
    expect(open('campaign_paused:c1')).toBe(true);
    const res = await resume(new NextRequest('https://kit.x.co/api/campaigns/c1/resume', { method: 'POST' }), { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(200);
    expect(open('campaign_paused:c1')).toBe(false);
    expect(open('campaign_paused:c2')).toBe(true);
  });

  it('lifting the sending stop resolves its alert', async () => {
    await raiseAlert('sending_stopped', 'sending_stopped', 'Stopped');
    expect(open('sending_stopped')).toBe(true);
    await liftSendingStop('u1', 'a@x.co');
    expect(open('sending_stopped')).toBe(false);
  });
});
