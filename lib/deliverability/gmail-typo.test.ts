import { describe, it, expect } from 'vitest';
import { suggestGmail } from './gmail-typo';
import { checkAddress } from './address-check';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789-';
const NOT_GMAIL = new Set(['mail', 'email', 'ymail']);

/** Every name one keystroke away from "gmail": a letter missing, added, changed or swapped. */
function oneEditFrom(word: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i <= word.length; i++) {
    if (i < word.length) out.add(word.slice(0, i) + word.slice(i + 1));
    for (const c of ALPHABET) {
      out.add(word.slice(0, i) + c + word.slice(i));
      if (i < word.length) out.add(word.slice(0, i) + c + word.slice(i + 1));
    }
    if (i < word.length - 1) out.add(word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2));
  }
  out.delete(word);
  return out;
}

describe('suggestGmail', () => {
  it('leaves gmail.com and other real domains alone', () => {
    for (const d of ['gmail.com', 'googlemail.com', 'mail.com', 'email.com', 'ymail.com', 'hotmail.com', 'gmx.com', 'acme.com', 'gmail.de']) {
      expect(suggestGmail(d), d).toBeNull();
    }
  });

  it('fixes every misspelling of "gmail" one keystroke away', () => {
    const names = [...oneEditFrom('gmail')].filter((n) => n && !NOT_GMAIL.has(n));
    expect(names.length).toBeGreaterThan(300);
    for (const n of names) expect(suggestGmail(`${n}.com`), n).toBe('gmail.com');
  });

  it('fixes every misspelling of ".com" one keystroke away after gmail', () => {
    for (const t of oneEditFrom('com')) {
      if (!t || t.includes('-')) continue;
      expect(suggestGmail(`gmail.${t}`), t).toBe('gmail.com');
    }
  });

  it('gives up at once on a long domain', () => {
    expect(suggestGmail('g'.repeat(60000) + '.com')).toBeNull();
    expect(suggestGmail('gmail.com.' + 'x'.repeat(10))).toBeNull();
  });

  it('fixes a misspelt name and ending together', () => {
    for (const d of ['gmial.con', 'gmal.cm', 'gamil.co', 'gnail.vom', 'gmaill.comm']) expect(suggestGmail(d), d).toBe('gmail.com');
  });

  it('fixes a missing, doubled, trailing or comma dot', () => {
    for (const d of ['gmailcom', 'gmail', 'gmial', 'gmail..com', 'gmail,com', 'gmail.com.', 'gmailcon', 'gmai.com.']) {
      expect(suggestGmail(d), d).toBe('gmail.com');
    }
  });
});

describe('checkAddress with a gmail typo', () => {
  const check = (email: string) => checkAddress(email, { lookupMx: async () => true });

  it('suggests the gmail spelling, keeping the mailbox name', async () => {
    for (const email of ['Jane.Doe@GMAIL.CON', 'jane@gmaik.com', 'jane@gmailcom', 'jane@gmail,com', 'jane@gimail.com', 'jane@gmsil.com']) {
      expect(await check(email), email).toEqual({ verdict: 'invalid', reason: 'typo', suggestion: email.split('@')[0].toLowerCase() + '@gmail.com' });
    }
  });

  it('accepts a real gmail.com address', async () => {
    expect((await check('jane@gmail.com')).verdict).toBe('ok');
  });
});

describe('the message for a gmail typo', () => {
  it('names Gmail', async () => {
    const { AddressRejectedError } = await import('./address-check');
    const e = new AddressRejectedError('typo', 'jane@gmail.com');
    expect(e.hint).toBe('That looks like a mistyped Gmail address.');
    expect(e.message).toBe('That looks like a mistyped Gmail address. Did you mean jane@gmail.com?');
  });

  it('stays general for other typos', async () => {
    const { AddressRejectedError } = await import('./address-check');
    const e = new AddressRejectedError('typo', 'jane@yahoo.com');
    expect(e.hint).toBeNull();
    expect(e.message).toBe('That email address looks mistyped. Did you mean jane@yahoo.com?');
  });
});
