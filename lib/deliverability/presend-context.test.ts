import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/db', () => ({ db: { contact: { findMany: vi.fn() } } }));
vi.mock('@/lib/brand/brand', () => ({ getBrand: vi.fn(async () => ({})), emailHeaderLogo: vi.fn(() => undefined) }));
const checkSenderDomain = vi.fn();
vi.mock('@/lib/email/domain-check', async (original) => ({
  ...(await original<typeof import('@/lib/email/domain-check')>()),
  checkSenderDomain: (...args: unknown[]) => checkSenderDomain(...args),
}));

import { db } from '@/lib/db';
import { checkDraft } from './presend-context';

const settings = { provider: 'SMTP', fromEmail: 'me@example.com', companyAddress: '1 Main St' };
const draft = { subject: 'Hi', previewText: 'p', html: '<p>{{city}} {{custom.city}}</p>' };
const ids = async (over: Partial<typeof draft> & { fromEmail?: string } = {}) =>
  (await checkDraft({ ...draft, ...over }, settings as any)).map((c) => c.id);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  (db as any).contact.findMany.mockResolvedValue([{ customFields: { city: 'Pune' } }, { customFields: null }]);
  checkSenderDomain.mockResolvedValue([{ key: 'dmarc', label: 'DMARC', state: 'fail', detail: '' }]);
});

describe('checkDraft', () => {
  it('lets the send through when the custom fields cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    checkSenderDomain.mockResolvedValue([]);
    (db as any).contact.findMany.mockRejectedValue(new Error('D1 down'));
    expect(await checkDraft(draft, settings as any)).toEqual([]);
  });

  it('only warns about an unknown field when the contact cap is reached', async () => {
    checkSenderDomain.mockResolvedValue([]);
    (db as any).contact.findMany.mockResolvedValue(Array.from({ length: 5000 }, () => ({ customFields: {} })));
    expect(await checkDraft(draft, settings as any)).toMatchObject([{ id: 'merge_unknown', severity: 'warn' }]);
  });

  it('knows contact custom fields and checks the draft sender domain', async () => {
    expect(await ids({ fromEmail: 'a@other.org' })).toEqual(['dmarc_missing']);
    expect(checkSenderDomain).toHaveBeenCalledWith('other.org', 'SMTP');
    expect((db as any).contact.findMany).toHaveBeenCalledWith({
      select: { customFields: true },
      orderBy: { createdAt: 'desc' },
      take: 5000,
    });
  });

  it('falls back to the saved From address', async () => {
    await ids();
    expect(checkSenderDomain).toHaveBeenCalledWith('example.com', 'SMTP');
  });

  it('skips the domain checks when the lookup fails or takes too long', async () => {
    checkSenderDomain.mockRejectedValue(new Error('down'));
    expect(await ids()).toEqual([]);

    vi.useFakeTimers();
    checkSenderDomain.mockReturnValue(new Promise(() => {}));
    const pending = ids();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await pending).toEqual([]);
  });

  it('measures the email with the footer and the address added', async () => {
    checkSenderDomain.mockResolvedValue([]);
    expect(await ids({ html: `<p>${'a'.repeat(99_900)}</p>` })).toEqual(['size']);
  });

  it('counts the preheader in the size', async () => {
    checkSenderDomain.mockResolvedValue([]);
    expect(await ids({ previewText: 'a'.repeat(100_000) })).toEqual(['size']);
  });
});
