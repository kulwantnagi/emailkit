import { describe, it, expect, vi } from 'vitest';
vi.mock('@/lib/db', () => ({ db: {} }));
import { checkAddress } from './address-check';

const lookupMx = vi.fn(async () => true as boolean | null);
const check = (email: string) => checkAddress(email, { lookupMx });

describe('checkAddress', () => {
  it('passes a normal address', async () => {
    expect(await check(' Jane@Acme.com ')).toEqual({ verdict: 'ok', reason: null, suggestion: null });
  });

  it('jane@gmial.com is a typo of jane@gmail.com', async () => {
    expect(await check('jane@gmial.com')).toEqual({ verdict: 'invalid', reason: 'typo', suggestion: 'jane@gmail.com' });
  });

  it('a mistyped ending is a typo of .com', async () => {
    expect(await check('jane@acme.con')).toEqual({ verdict: 'invalid', reason: 'typo', suggestion: 'jane@acme.com' });
  });

  it('info@acme.com is risky (role)', async () => {
    expect(await check('info@acme.com')).toMatchObject({ verdict: 'risky', reason: 'role' });
    expect(await check('info+news@acme.com')).toMatchObject({ verdict: 'risky', reason: 'role' });
  });

  it('x@mailinator.com is risky (disposable)', async () => {
    expect(await check('x@mailinator.com')).toMatchObject({ verdict: 'risky', reason: 'disposable' });
  });

  it('a@sub.mailinator.com is disposable', async () => {
    expect(await check('a@sub.mailinator.com')).toMatchObject({ verdict: 'risky', reason: 'disposable' });
  });

  it('spam traps are invalid', async () => {
    expect(await check('spam.trap@acme.com')).toMatchObject({ verdict: 'invalid', reason: 'trap' });
    expect(await check('honeypot1@acme.com')).toMatchObject({ verdict: 'invalid', reason: 'trap' });
  });

  it('DNS failure gives unknown, not invalid', async () => {
    expect(await checkAddress('jane@acme.com', { lookupMx: async () => null })).toMatchObject({ verdict: 'unknown', reason: null });
    const broken = async () => {
      throw new Error('timeout');
    };
    expect(await checkAddress('jane@acme.com', { lookupMx: broken })).toMatchObject({ verdict: 'unknown' });
  });

  it('null MX is invalid', async () => {
    expect(await checkAddress('jane@acme.com', { lookupMx: async () => false })).toMatchObject({ verdict: 'invalid', reason: 'no_mx' });
  });

  it('quoted local part is a syntax error', async () => {
    for (const bad of ['"jane doe"@acme.com', 'jane..doe@acme.com', 'jane@acme', 'jane@-acme.com', 'jane@acme.c0', 'jane@a@b.com']) {
      expect(await check(bad), bad).toMatchObject({ verdict: 'invalid', reason: 'syntax' });
    }
    expect(await check("o'hara+x@acme.xn--p1ai")).toMatchObject({ verdict: 'ok' });
  });
});
