import { describe, expect, it } from 'vitest';
import { inboxProviderOf } from './inbox-provider';

describe('inboxProviderOf', () => {
  it('hotmail.co.uk is outlook', () => expect(inboxProviderOf('a@hotmail.co.uk')).toBe('outlook'));
  it('GMAIL.com is gmail', () => expect(inboxProviderOf('A@GMAIL.com')).toBe('gmail'));
  it('example.com is other', () => expect(inboxProviderOf('a@example.com')).toBe('other'));

  it.each([
    ['a@googlemail.com', 'gmail'],
    ['a@outlook.com', 'outlook'],
    ['a@outlook.fr', 'outlook'],
    ['a@live.com', 'outlook'],
    ['a@msn.com', 'outlook'],
    ['a@yahoo.co.in', 'yahoo'],
    ['a@ymail.com', 'yahoo'],
    ['a@rocketmail.com', 'yahoo'],
    ['a@aol.com', 'yahoo'],
    ['a@icloud.com', 'icloud'],
    ['a@me.com', 'icloud'],
    ['a@mac.com', 'icloud'],
  ])('%s is %s', (email, provider) => expect(inboxProviderOf(email)).toBe(provider));

  it('company domains and look-alikes stay other', () => {
    expect(inboxProviderOf('a@mygmail.com')).toBe('other');
    expect(inboxProviderOf('a@gmail.com.evil.io')).toBe('other');
    expect(inboxProviderOf('a@liveandlearn.com')).toBe('other');
    expect(inboxProviderOf('a@msn.org')).toBe('other');
    expect(inboxProviderOf('no-at-sign')).toBe('other');
  });

  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'])(
    'a@%s is other, never an inherited object member',
    (name) => expect(inboxProviderOf(`a@${name}`)).toBe('other')
  );

  it('only ever returns one of the five provider names', () => {
    for (const email of ['a@constructor', 'a@__proto__', 'x', '', '@', 'a@b@c', 'a@gmail.com']) {
      expect(['gmail', 'outlook', 'yahoo', 'icloud', 'other']).toContain(inboxProviderOf(email));
    }
  });
});
