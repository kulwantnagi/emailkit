import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/auth/server-session', () => ({
  getServerSession: async () => ({ user: { id: 'u1', email: 'a@b.co', role: 'super_admin' } }),
}));
vi.mock('@/lib/email/delivery', () => ({
  getEmailSettings: async () => ({ provider: 'SES', sesAccessKeyId: 'k', sesSecretAccessKey: 's', sesRegion: 'us-east-1' }),
}));
const getSesAccount = vi.fn();
vi.mock('@/lib/email/ses-account', () => ({ getSesAccount: (...a: unknown[]) => getSesAccount(...a) }));

import { GET } from './route';

const call = async () => (await GET(new NextRequest('https://mail.test/api/settings/email/pace'), { params: Promise.resolve({}) } as any)).json();

describe('GET /api/settings/email/pace', () => {
  it('says why nothing goes out when the daily quota is used up', async () => {
    getSesAccount.mockResolvedValue({ maxSendRate: 14, max24HourSend: 200, sentLast24Hours: 200 });
    const json = await call();
    expect(json.data).toMatchObject({ applies: true, perMinute: 0, remaining24h: 0, reason: expect.stringMatching(/quota is used up/) });
  });

  it('gives no reason while it can send', async () => {
    getSesAccount.mockResolvedValue({ maxSendRate: 14, max24HourSend: 50_000, sentLast24Hours: 0 });
    const json = await call();
    expect(json.data).toMatchObject({ perMinute: 448 });
    expect(json.data).not.toHaveProperty('reason');
  });
});
