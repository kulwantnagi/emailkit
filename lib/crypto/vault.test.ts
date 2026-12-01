import { beforeEach, describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './vault';

describe('vault (AES-256-GCM encryption at rest)', () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = 'super-secret-key-for-vault-testing-123456';
  });

  it('encrypts plaintext into enc:v1 format and decrypts accurately', () => {
    const rawApiKey = 're_1234567890abcdefghijklmn';
    const encrypted = encryptSecret(rawApiKey);

    expect(encrypted).toBeTruthy();
    expect(encrypted?.startsWith('enc:v1:')).toBe(true);
    expect(encrypted).not.toContain(rawApiKey);

    const decrypted = decryptSecret(encrypted);
    expect(decrypted).toBe(rawApiKey);
  });

  it('transparently returns unencrypted legacy strings', () => {
    const legacyKey = 'plain-text-legacy-key-999';
    expect(decryptSecret(legacyKey)).toBe(legacyKey);
  });

  it('handles empty and null values gracefully', () => {
    expect(encryptSecret('')).toBeNull();
    expect(encryptSecret(null)).toBeNull();
    expect(decryptSecret('')).toBe('');
    expect(decryptSecret(null)).toBe('');
  });

  it('does not double encrypt already encrypted strings', () => {
    const raw = 'secret-value';
    const enc1 = encryptSecret(raw);
    const enc2 = encryptSecret(enc1);
    expect(enc2).toBe(enc1);
    expect(decryptSecret(enc2)).toBe(raw);
  });
});
