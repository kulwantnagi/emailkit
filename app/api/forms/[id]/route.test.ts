import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', () => ({ db: { form: { update: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) } } }));
vi.mock('@/lib/auth/server-session', () => ({ getServerSession: async () => ({ user: { id: 'u1', email: 'a@b.co', role: 'admin' } }) }));
const resolveAlert = vi.hoisted(() => vi.fn());
vi.mock('@/lib/deliverability/alerts', () => ({ resolveAlert }));

import { DELETE, PUT } from './route';

const context = { params: Promise.resolve({ id: 'f1' }) };
const put = (body: object) =>
  PUT(new NextRequest('https://mail.test/api/forms/f1', { method: 'PUT', body: JSON.stringify(body) }), context);
const resolved = () => resolveAlert.mock.calls.map((c) => c[0]);

describe('form alerts', () => {
  beforeEach(() => resolveAlert.mockClear());

  it('are resolved when the form is deleted', async () => {
    await DELETE(new NextRequest('https://mail.test/api/forms/f1', { method: 'DELETE' }), context);
    expect(resolved()).toEqual(['signup_hold:f1', 'confirmation_rate:f1']);
  });

  it('the confirm rate alert is resolved when double opt-in is turned off', async () => {
    await put({ doubleOptIn: false });
    expect(resolved()).toEqual(['confirmation_rate:f1']);
  });

  it('are left alone by other edits', async () => {
    await put({ name: 'New name' });
    await put({ doubleOptIn: true });
    expect(resolveAlert).not.toHaveBeenCalled();
  });
});

describe('saving a form', () => {
  beforeEach(async () => {
    const { db } = await import('@/lib/db');
    (db.form.update as any).mockClear();
  });

  it('refuses a redirect that is not an http or https address', async () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x', '";alert(1);//', 'vbscript:x']) {
      const res = await put({ redirectUrl: url });
      expect(res.status, url).toBe(400);
    }
    const { db } = await import('@/lib/db');
    expect(db.form.update).not.toHaveBeenCalled();
  });

  it('accepts a web address, or none', async () => {
    expect((await put({ redirectUrl: 'https://acme.com/thanks' })).status).toBe(200);
    expect((await put({ redirectUrl: '' })).status).toBe(200);
    expect((await put({ redirectUrl: null })).status).toBe(200);
  });

  it('refuses an unknown form type', async () => {
    expect((await put({ type: 'INLINE";alert(1);//' })).status).toBe(400);
    expect((await put({ type: 'MODAL' })).status).toBe(200);
  });
});

