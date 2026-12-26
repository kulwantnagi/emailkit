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
