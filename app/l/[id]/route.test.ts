import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const db = vi.hoisted(() => ({
  linkTrigger: { findUnique: vi.fn(), update: vi.fn() },
  contact: { findFirst: vi.fn() },
  broadcastRecipient: { findUnique: vi.fn(), update: vi.fn() },
  broadcast: { update: vi.fn() },
  emailLog: { findFirst: vi.fn() },
}));
vi.mock('@/lib/db', () => ({ db }));
const intake = vi.hoisted(() => ({ tag: vi.fn(async () => {}), untag: vi.fn(async () => {}) }));
vi.mock('@/lib/contacts/intake', () => ({ contactIntake: intake }));
const touch = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/engagement', () => ({ touchContactEngagement: touch }));
const dispatch = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/lib/rules-engine', () => ({ dispatchAutomationEvent: dispatch }));

import { GET } from './route';

const SENT = new Date('2026-12-01T10:00:00Z');
const CHROME = 'Mozilla/5.0 Chrome/120';
const call = (userAgent: string | null, query = 'c=c1&r=r1') =>
  GET(new NextRequest(`https://mail.test/l/t1?${query}`, { headers: userAgent ? { 'user-agent': userAgent } : {} }), {
    params: Promise.resolve({ id: 't1' }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  db.linkTrigger.findUnique.mockResolvedValue({ id: 't1', targetUrl: 'https://example.com/go', targetTagId: 'tag1', actionType: 'ADD_TAG' });
  db.linkTrigger.update.mockResolvedValue({});
  db.contact.findFirst.mockResolvedValue({ id: 'c1' });
  db.broadcastRecipient.findUnique.mockResolvedValue({ id: 'r1', broadcastId: 'b1' });
  db.emailLog.findFirst.mockResolvedValue({ createdAt: new Date(Date.now() - 10 * 60_000) });
});

const nothingCounted = () => {
  expect(db.linkTrigger.update).not.toHaveBeenCalled();
  expect(intake.tag).not.toHaveBeenCalled();
  expect(intake.untag).not.toHaveBeenCalled();
  expect(touch).not.toHaveBeenCalled();
  expect(dispatch).not.toHaveBeenCalled();
  expect(db.broadcast.update).not.toHaveBeenCalled();
  expect(db.broadcastRecipient.update).not.toHaveBeenCalled();
};

describe('GET /l/[id]', () => {
  it('a person click counts, tags and redirects', async () => {
    const res = await call(CHROME);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://example.com/go');
    expect(db.linkTrigger.update).toHaveBeenCalled();
    expect(intake.tag).toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalled();
  });

  it('a scanner user agent still redirects but does nothing else', async () => {
    const res = await call('Mozilla/5.0 Microsoft Office Safelinks');
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://example.com/go');
    nothingCounted();
  });

  it('a missing user agent is a machine', async () => {
    const res = await call(null);
    expect(res.status).toBe(302);
    nothingCounted();
  });

  it('a click within the scanner window of the campaign email is a machine', async () => {
    db.emailLog.findFirst.mockResolvedValue({ createdAt: new Date(Date.now() - 30_000) });
    const res = await call(CHROME);
    expect(res.status).toBe(302);
    expect(db.emailLog.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { origin: 'CAMPAIGN', originId: 'r1' } }));
    nothingCounted();
  });

  it('without a recipient id only the user agent decides', async () => {
    const res = await call(CHROME, 'c=c1');
    expect(res.status).toBe(302);
    expect(db.emailLog.findFirst).not.toHaveBeenCalled();
    expect(db.linkTrigger.update).toHaveBeenCalled();
  });
});
