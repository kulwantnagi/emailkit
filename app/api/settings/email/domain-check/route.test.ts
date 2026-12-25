import { beforeEach, describe, expect, it, vi } from 'vitest';

const getEmailSettings = vi.fn();
const getSesIdentity = vi.fn();
const getSesAccount = vi.fn();
const checkSenderDomain = vi.fn();
vi.mock('@/lib/email/delivery', () => ({ getEmailSettings: () => getEmailSettings() }));
vi.mock('@/lib/email/ses-account', () => ({
  getSesIdentity: (...a: unknown[]) => getSesIdentity(...a),
  getSesAccount: (...a: unknown[]) => getSesAccount(...a),
}));
vi.mock('@/lib/email/domain-check', () => ({
  domainOf: () => 'example.com',
  checkSenderDomain: (...a: unknown[]) => checkSenderDomain(...a),
}));
vi.mock('@/lib/http/route', () => ({ route: (_: string, handler: unknown) => handler, HttpError: Error }));

import { GET } from './route';

const get = () => (GET as unknown as () => Promise<Response>)();

beforeEach(() => {
  vi.clearAllMocks();
  checkSenderDomain.mockResolvedValue([]);
});

describe('domain check route', () => {
  it('passes the SES identity and account to the check when the provider is SES', async () => {
    getEmailSettings.mockResolvedValue({
      provider: 'SES',
      fromEmail: 'a@example.com',
      sesAccessKeyId: 'id',
      sesSecretAccessKey: 'secret',
      sesRegion: 'ap-south-1',
    });
    getSesIdentity.mockResolvedValue({ error: 'x' });
    getSesAccount.mockResolvedValue({ error: 'y' });
    await get();
    const creds = expect.objectContaining({ accessKeyId: 'id', secretAccessKey: 'secret', region: 'ap-south-1' });
    expect(getSesIdentity).toHaveBeenCalledWith(creds, 'example.com');
    expect(getSesAccount).toHaveBeenCalledWith(creds);
    expect(checkSenderDomain).toHaveBeenCalledWith('example.com', 'SES', undefined, {
      identity: { error: 'x' },
      account: { error: 'y' },
    });
  });

  it('does not call SES for other providers', async () => {
    getEmailSettings.mockResolvedValue({ provider: 'SMTP', fromEmail: 'a@example.com' });
    await get();
    expect(getSesIdentity).not.toHaveBeenCalled();
    expect(getSesAccount).not.toHaveBeenCalled();
    expect(checkSenderDomain).toHaveBeenCalledWith('example.com', 'SMTP', undefined, undefined);
  });
});
