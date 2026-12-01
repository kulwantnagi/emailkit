import { getCloudflareContext } from '@opennextjs/cloudflare';
import { PrismaClient } from '@prisma/client';
import { PrismaD1 } from '@prisma/adapter-d1';

let fallbackPrisma: PrismaClient | null = null;
const d1ClientMap = new WeakMap<object, PrismaClient>();
let cachedD1Client: PrismaClient | null = null;

export function getPrismaClient(): PrismaClient {
  try {
    const cf = getCloudflareContext();
    const env = cf?.env as any;
    if (env?.DB) {
      const dbBinding = env.DB as object;
      let client = d1ClientMap.get(dbBinding);
      if (!client) {
        const adapter = new PrismaD1(env.DB);
        client = new PrismaClient({ adapter });
        d1ClientMap.set(dbBinding, client);
      }
      cachedD1Client = client;
      return client;
    }
  } catch {
    // When running outside Cloudflare Workers runtime or in static compilation
  }

  // If we already established a working D1 client in this isolate, keep using it
  if (cachedD1Client) {
    return cachedD1Client;
  }

  if (!fallbackPrisma) {
    fallbackPrisma = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    });
  }
  return fallbackPrisma;
}

export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaClient();
    const value = (client as any)[prop];
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  },
});
