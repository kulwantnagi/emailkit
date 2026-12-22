import { afterAll, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: () => { throw new Error('not on Workers'); } }));

import { diskStore, uploadsDir } from './storage';

const dir = mkdtempSync(join(tmpdir(), 'emailkit-brand-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('uploadsDir', () => {
  it('prefers UPLOADS_DIR, then the folder of an absolute SQLite path, then ./data/uploads', () => {
    expect(uploadsDir({ UPLOADS_DIR: '/srv/up' }, '/app')).toBe('/srv/up');
    expect(uploadsDir({ DATABASE_URL: 'file:/app/data/emailkit.db' }, '/app')).toBe('/app/data/uploads');
    expect(uploadsDir({ DATABASE_URL: 'file:./dev.db' }, '/app')).toBe('/app/data/uploads');
    expect(uploadsDir({}, '/work/')).toBe('/work/data/uploads');
  });
});

describe('diskStore', () => {
  it('writes, reads and deletes files with their type', async () => {
    const store = diskStore(dir);
    expect(await store.get('brand/logo')).toBeNull();
    await store.put('brand/logo', new Uint8Array([1, 2, 3]), 'image/png');
    expect(await store.get('brand/logo')).toEqual({ bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' });
    await store.delete('brand/logo');
    expect(await store.get('brand/logo')).toBeNull();
  });

  it('refuses keys that would leave the folder', async () => {
    const store = diskStore(dir);
    await expect(store.put('../escape', new Uint8Array([1]), 'image/png')).rejects.toThrow('Invalid storage key');
    await expect(store.get('/etc/passwd')).rejects.toThrow('Invalid storage key');
  });
});
