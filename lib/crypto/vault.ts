import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';

function getEncryptionKey(): Buffer {
  const secret = process.env.ENCRYPTION_SECRET || process.env.AUTH_SECRET || process.env.NEON_AUTH_COOKIE_SECRET;
  if (!secret) {
    throw new Error('Encryption secret is not configured (AUTH_SECRET or ENCRYPTION_SECRET required)');
  }
  // Derive a fixed 32-byte (256-bit) key using SHA-256
  return createHash('sha256').update(`db-secret-vault:${secret}`).digest();
}

/**
 * Encrypts a sensitive string using AES-256-GCM.
 * Output format: enc:v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>
 */
export function encryptSecret(plainText: string | null | undefined): string | null {
  if (!plainText || typeof plainText !== 'string') return null;
  // If already encrypted, return as is
  if (plainText.startsWith(PREFIX)) return plainText;

  const key = getEncryptionKey();
  const iv = randomBytes(12); // 96-bit IV for GCM
  const cipher = createCipheriv('aes-256-gcm', key, iv);

  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a string if it was encrypted with encryptSecret.
 * If the string is unencrypted (legacy value), it returns it as-is for transparent backward compatibility.
 */
export function decryptSecret(cipherText: string | null | undefined): string {
  if (!cipherText || typeof cipherText !== 'string') return '';
  if (!cipherText.startsWith(PREFIX)) {
    // Unencrypted legacy value
    return cipherText;
  }

  const parts = cipherText.slice(PREFIX.length).split(':');
  if (parts.length !== 3) {
    console.error('Invalid encrypted secret format');
    return '';
  }

  const [ivHex, authTagHex, encryptedHex] = parts;

  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const encrypted = Buffer.from(encryptedHex, 'hex');

    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (error) {
    console.error('Failed to decrypt secret:', error);
    return '';
  }
}
