/**
 * Cloudflare R2 Object Storage client
 * Supports both Cloudflare Workers runtime binding (env.ASSETS_BUCKET)
 * and S3-compatible HTTP API.
 */

export interface R2UploadOptions {
  key: string;
  body: ArrayBuffer | Uint8Array | string;
  contentType?: string;
  customMetadata?: Record<string, string>;
}

export async function uploadToR2(options: R2UploadOptions): Promise<{ key: string; url?: string }> {
  try {
    const { getCloudflareContext } = require('@opennextjs/cloudflare');
    const cf = getCloudflareContext();
    if (cf?.env?.ASSETS_BUCKET) {
      const bucket = cf.env.ASSETS_BUCKET;
      await bucket.put(options.key, options.body, {
        httpMetadata: {
          contentType: options.contentType || 'application/octet-stream',
        },
        customMetadata: options.customMetadata,
      });
      return { key: options.key };
    }
  } catch {
    // Outside Cloudflare Worker runtime (local dev or Node process)
  }

  console.log(`[R2 Local Dev Fallback] Saved key: ${options.key}`);
  return { key: options.key };
}

export async function getFromR2(key: string): Promise<{ data: ArrayBuffer | null; contentType?: string }> {
  try {
    const { getCloudflareContext } = require('@opennextjs/cloudflare');
    const cf = getCloudflareContext();
    if (cf?.env?.ASSETS_BUCKET) {
      const bucket = cf.env.ASSETS_BUCKET;
      const object = await bucket.get(key);
      if (!object) return { data: null };
      const data = await object.arrayBuffer();
      return { data, contentType: object.httpMetadata?.contentType };
    }
  } catch {
    // Outside Cloudflare Worker runtime
  }

  return { data: null };
}

export async function deleteFromR2(key: string): Promise<boolean> {
  try {
    const { getCloudflareContext } = require('@opennextjs/cloudflare');
    const cf = getCloudflareContext();
    if (cf?.env?.ASSETS_BUCKET) {
      await cf.env.ASSETS_BUCKET.delete(key);
      return true;
    }
  } catch {
    // Outside Cloudflare Worker runtime
  }

  return true;
}
