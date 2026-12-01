import crypto from 'crypto';
import bcrypt from 'bcryptjs';

/**
 * Verify a plain text password against a stored hash.
 * Supports:
 * 1. Neon Auth scrypt format (salt:key)
 * 2. Standard bcrypt ($2a$, $2b$, $2y$)
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false;

  // 1. Neon Auth scrypt format (salt:key)
  if (storedHash.includes(':')) {
    const parts = storedHash.split(':');
    if (parts.length === 2) {
      const [saltHex, keyHex] = parts;
      const salts: (Buffer | string)[] = [Buffer.from(saltHex, 'hex'), saltHex];
      for (const salt of salts) {
        try {
          const derived = crypto.scryptSync(password, salt as any, 64, {
            N: 16384,
            r: 8,
            p: 1,
          });
          const derivedBuf = Buffer.from(derived.toString('hex'));
          const keyBuf = Buffer.from(keyHex);
          if (derivedBuf.length === keyBuf.length && crypto.timingSafeEqual(derivedBuf, keyBuf)) {
            return true;
          }
        } catch (err) {
          // ignore error and try next representation
        }
      }
    }
  }

  // 2. Bcrypt format
  if (storedHash.startsWith('$2')) {
    try {
      return bcrypt.compareSync(password, storedHash);
    } catch (err) {
      console.warn('Bcrypt verification error:', err);
    }
  }

  return false;
}

/**
 * Hash a password using bcrypt
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hashSync(password, 10);
}
