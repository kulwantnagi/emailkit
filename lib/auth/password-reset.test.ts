import { beforeAll, describe, expect, it } from 'vitest';
import { createSessionToken, verifySessionToken } from './session';
import { createPasswordResetToken, passwordFingerprint, passwordProblem, readPasswordResetToken } from './password-reset';

beforeAll(() => {
  process.env.AUTH_SECRET = 'test-secret-for-password-reset';
});

describe('password reset token', () => {
  it('round-trips the user and the password fingerprint', async () => {
    const token = await createPasswordResetToken({ id: 'u1', passwordHash: '$2b$old' });
    expect(await readPasswordResetToken(token)).toEqual({ userId: 'u1', fingerprint: passwordFingerprint('$2b$old') });
  });

  it('no longer matches once the password has changed', async () => {
    const token = await createPasswordResetToken({ id: 'u1', passwordHash: '$2b$old' });
    const read = await readPasswordResetToken(token);
    expect(read?.fingerprint).not.toBe(passwordFingerprint('$2b$new'));
  });

  it('rejects junk, tampering and other kinds of token', async () => {
    const token = await createPasswordResetToken({ id: 'u1', passwordHash: 'x' });
    expect(await readPasswordResetToken(token.slice(0, -2) + 'zz')).toBeNull();
    expect(await readPasswordResetToken('nope')).toBeNull();
    expect(await readPasswordResetToken(undefined)).toBeNull();
    const session = await createSessionToken({ userId: 'u1', email: 'a@b.co', role: 'admin' });
    expect(await readPasswordResetToken(session)).toBeNull();
    expect((await verifySessionToken(token))?.userId).toBeUndefined();
  });
});

describe('passwordProblem', () => {
  it('requires length, complexity, and matching confirmation', () => {
    expect(passwordProblem('short')).toMatch(/at least 10/);
    expect(passwordProblem('long-enough-pw', 'different-pw!!')).toMatch(/do not match/);
    expect(passwordProblem('alllowercase123!', 'alllowercase123!')).toMatch(/uppercase/i);
    expect(passwordProblem('ALLUPPERCASE123!', 'ALLUPPERCASE123!')).toMatch(/lowercase/i);
    expect(passwordProblem('NoNumbersHere!', 'NoNumbersHere!')).toMatch(/number/i);
    expect(passwordProblem('NoSpecial12345', 'NoSpecial12345')).toMatch(/special character/i);
    expect(passwordProblem('ValidPassword123!', 'ValidPassword123!')).toBeNull();
    expect(passwordProblem(undefined)).toMatch(/at least 10/);
  });
});
