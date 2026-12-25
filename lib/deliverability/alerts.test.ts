import { beforeEach, describe, expect, it, vi } from 'vitest';

// A small in-memory stand-in for the three tables calls alerts.ts makes. Every operation checks and
// changes its row in one synchronous step, as a database does, so two raises can really race.
const store = vi.hoisted(() => {
  const state = { rows: [] as any[], users: [] as any[], failWith: null as Error | null, seq: 0 };
  const match = (r: any, where: any) =>
    Object.entries(where).every(([k, v]: [string, any]) =>
      v && typeof v === 'object' && 'not' in v ? r[k] !== v.not : v && typeof v === 'object' && 'in' in v ? v.in.includes(r[k]) : r[k] === v
    );
  const guard = () => {
    if (state.failWith) throw state.failWith;
  };
  const db = {
    deliverabilityAlert: {
      findUnique: async ({ where }: any) => (guard(), state.rows.find((r) => match(r, where)) ?? null),
      findMany: async ({ where, take }: any) => (guard(), state.rows.filter((r) => match(r, where)).slice(0, take)),
      create: async ({ data }: any) => {
        guard();
        await Promise.resolve();
        if (state.rows.some((r) => r.key === data.key)) throw Object.assign(new Error('Unique constraint'), { code: 'P2002' });
        const row = { id: `a${++state.seq}`, createdAt: new Date(), resolvedAt: null, emailedAt: null, ...data };
        state.rows.push(row);
        return row;
      },
      updateMany: async ({ where, data }: any) => {
        guard();
        await Promise.resolve();
        const hit = state.rows.filter((r) => match(r, where));
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      },
    },
    user: { findMany: async () => state.users.filter((u) => ['super_admin', 'admin'].includes(u.role)) },
  };
  return { state, db };
});
vi.mock('@/lib/db', () => ({ db: store.db }));

import { raiseAlert, resolveAlert } from './alerts';

const { state } = store;
const NOW = new Date('2026-12-25T10:00:00Z');
let send: ReturnType<typeof vi.fn>;

beforeEach(() => {
  state.rows = [];
  state.failWith = null;
  state.users = [
    { email: 'owner@x.co', role: 'super_admin' },
    { email: 'admin@x.co', role: 'admin' },
    { email: 'ed@x.co', role: 'editor' },
    { email: 'view@x.co', role: 'viewer' },
  ];
  send = vi.fn(async () => ({ ok: true, provider: 'SMTP' }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const raise = (key = 'sending_stopped', msg = 'Sending stopped', kind: any = 'sending_stopped') =>
  raiseAlert(kind, key, msg, { send: send as any, now: NOW });

describe('raiseAlert', () => {
  it('emails admins once for the same key', async () => {
    await raise();
    await raise('sending_stopped', 'Sending stopped again');
    expect(send).toHaveBeenCalledTimes(2); // owner + admin, from the first raise only
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0].message).toBe('Sending stopped again');
    expect(state.rows[0].emailedAt).toEqual(NOW);
  });

  it('emails again after it was resolved', async () => {
    await raise();
    await resolveAlert('sending_stopped');
    expect(state.rows[0].resolvedAt).toBeInstanceOf(Date);
    await raise('sending_stopped', 'Stopped once more');
    expect(send).toHaveBeenCalledTimes(4);
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0]).toMatchObject({ resolvedAt: null, message: 'Stopped once more', createdAt: NOW });
  });

  it("a send failure doesn't throw", async () => {
    send.mockRejectedValue(new Error('smtp down'));
    await expect(raise()).resolves.toBeUndefined();
    expect(state.rows).toHaveLength(1);
    expect(state.rows[0].emailedAt).toBeNull();
    send.mockResolvedValue({ ok: false, provider: 'SMTP', error: 'refused' });
    await expect(raise('x', 'm', 'blocklist')).resolves.toBeUndefined();
    expect(state.rows).toHaveLength(2);
  });

  it('two concurrent raises for one new key send one set of emails', async () => {
    await Promise.all([raise(), raise(), raise()]);
    expect(state.rows).toHaveLength(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('two concurrent raises after a resolve send one set of emails', async () => {
    await raise();
    await resolveAlert('sending_stopped');
    send.mockClear();
    await Promise.all([raise(), raise()]);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('only super_admin and admin are emailed', async () => {
    await raise();
    expect(send.mock.calls.map((c) => c[0].to).sort()).toEqual(['admin@x.co', 'owner@x.co']);
  });

  it('writes the subject, truncated to 150 characters, and a link by kind', async () => {
    await raise('campaign_paused:c1', 'x'.repeat(300), 'campaign_paused');
    const mail = send.mock.calls[0][0];
    expect(mail.subject).toHaveLength(150);
    expect(mail.subject.startsWith('EmailKit: xxx')).toBe(true);
    expect(mail.html).toMatch(/\/campaigns\/c1"/);
    send.mockClear();
    await raise();
    expect(send.mock.calls[0][0].html).toContain('/settings/delivery');
    send.mockClear();
    await raise('postmaster_spam:x.co', 'Spam', 'postmaster_spam');
    expect(send.mock.calls[0][0].html).toContain('/settings/delivery"');
    send.mockClear();
    await raise('blocklist:x', 'Listed', 'blocklist');
    expect(send.mock.calls[0][0].html).toMatch(/href="[^"]*\/"/);
  });

  it('escapes the message in the email body', async () => {
    await raise('k', '<b>hi</b> & co', 'blocklist');
    expect(send.mock.calls[0][0].html).toContain('&lt;b&gt;hi&lt;/b&gt; &amp; co');
  });

  it('raiseAlert never throws when the database fails', async () => {
    state.failWith = new Error('db down');
    await expect(raise()).resolves.toBeUndefined();
    await expect(resolveAlert('sending_stopped')).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });
});
