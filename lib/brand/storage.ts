import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * Where brand files live. On Cloudflare that is the R2 bucket bound as ASSETS_BUCKET; on a
 * Node server it is a folder on disk, next to the SQLite database by default so a persistent
 * volume for the database keeps the uploads too. Set UPLOADS_DIR to choose another folder.
 */

export interface StoredFile {
  bytes: Uint8Array;
  contentType: string;
}

export interface FileStore {
  get(key: string): Promise<StoredFile | null>;
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export class StorageUnavailableError extends Error {}

interface R2Bucket {
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } } | null>;
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
}

function r2Bucket(): R2Bucket | null {
  try {
    const env = getCloudflareContext()?.env as { ASSETS_BUCKET?: R2Bucket } | undefined;
    return env?.ASSETS_BUCKET ?? null;
  } catch {
    return null;
  }
}

/** Running inside Cloudflare Workers, where there is no disk to fall back on. */
function onWorkers(): boolean {
  return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
}

export function r2Store(bucket: R2Bucket): FileStore {
  return {
    async get(key) {
      const object = await bucket.get(key);
      if (!object) return null;
      return {
        bytes: new Uint8Array(await object.arrayBuffer()),
        contentType: object.httpMetadata?.contentType || 'application/octet-stream',
      };
    },
    async put(key, bytes, contentType) {
      await bucket.put(key, bytes, { httpMetadata: { contentType } });
    },
    async delete(key) {
      await bucket.delete(key);
    },
  };
}

/** The folder used on a Node server. */
export function uploadsDir(env: Record<string, string | undefined> = process.env, cwd = process.cwd()): string {
  if (env.UPLOADS_DIR?.trim()) return env.UPLOADS_DIR.trim();
  const database = (env.DATABASE_URL || '').match(/^file:(\/[^?]+)/);
  if (database) return database[1].replace(/\/[^/]*$/, '') + '/uploads';
  return `${cwd.replace(/\/$/, '')}/data/uploads`;
}

/** Keys are fixed names chosen by this app, never user input; this keeps them inside the folder. */
function safeKey(key: string): string {
  if (!/^[a-z0-9][a-z0-9/_.-]*$/.test(key) || key.includes('..')) throw new Error(`Invalid storage key: ${key}`);
  return key;
}

export function diskStore(dir: string): FileStore {
  const typeFile = (key: string) => `${dir}/${safeKey(key)}.type`;
  const dataFile = (key: string) => `${dir}/${safeKey(key)}`;
  return {
    async get(key) {
      const fs = await import('node:fs/promises');
      try {
        const [bytes, contentType] = await Promise.all([fs.readFile(dataFile(key)), fs.readFile(typeFile(key), 'utf8')]);
        return { bytes: new Uint8Array(bytes), contentType: contentType.trim() || 'application/octet-stream' };
      } catch (error: any) {
        if (error?.code === 'ENOENT') return null;
        throw error;
      }
    },
    async put(key, bytes, contentType) {
      const fs = await import('node:fs/promises');
      const file = dataFile(key);
      await fs.mkdir(file.replace(/\/[^/]*$/, ''), { recursive: true });
      await fs.writeFile(file, bytes);
      await fs.writeFile(typeFile(key), contentType);
    },
    async delete(key) {
      const fs = await import('node:fs/promises');
      await Promise.all([fs.rm(dataFile(key), { force: true }), fs.rm(typeFile(key), { force: true })]);
    },
  };
}

export function fileStore(): FileStore {
  const bucket = r2Bucket();
  if (bucket) return r2Store(bucket);
  if (onWorkers()) {
    throw new StorageUnavailableError('Uploads need an R2 bucket bound as ASSETS_BUCKET in wrangler.jsonc.');
  }
  return diskStore(uploadsDir());
}
