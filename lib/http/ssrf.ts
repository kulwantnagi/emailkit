import { isIP } from 'node:net';

const DISALLOWED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  'metadata.google.internal',
  'instance-data',
]);

const DISALLOWED_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.lan',
  '.home.arpa',
];

/**
 * Checks if an IPv4 address falls within a reserved, loopback, or private range.
 */
function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => isNaN(p) || p < 0 || p > 255)) {
    return true; // malformed, treat as unsafe
  }

  const [a, b] = parts;

  // 0.0.0.0/8 - Current network
  if (a === 0) return true;
  // 10.0.0.0/8 - Private
  if (a === 10) return true;
  // 127.0.0.0/8 - Loopback
  if (a === 127) return true;
  // 169.254.0.0/16 - Link-local / Cloud Metadata (AWS, GCP, Azure, DigitalOcean)
  if (a === 169 && b === 254) return true;
  // 172.16.0.0/12 - Private (172.16.0.0 - 172.31.255.255)
  if (a === 172 && b >= 16 && b <= 31) return true;
  // 192.168.0.0/16 - Private
  if (a === 192 && b === 168) return true;
  // 100.64.0.0/10 - Carrier-Grade NAT
  if (a === 100 && b >= 64 && b <= 127) return true;
  // 255.255.255.255 - Broadcast
  if (a === 255) return true;

  return false;
}

/**
 * Checks if an IPv6 address falls within a reserved, loopback, or private range.
 */
function isPrivateOrReservedIPv6(ip: string): boolean {
  const clean = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (clean === '::1' || clean === '::' || clean.startsWith('::ffff:')) {
    // Check mapped IPv4
    if (clean.startsWith('::ffff:')) {
      const ipv4Part = clean.replace('::ffff:', '');
      if (isIP(ipv4Part) === 4) return isPrivateOrReservedIPv4(ipv4Part);
    }
    return true;
  }
  // fc00::/7 - Unique local addresses (ULAs)
  if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
  // fe80::/10 - Link-local
  if (/^fe[89ab]/i.test(clean)) return true;

  return false;
}

export interface UrlValidationResult {
  allowed: boolean;
  reason?: string;
  url?: URL;
}

/**
 * Validates whether an outgoing HTTP/HTTPS target is safe from SSRF attacks.
 */
export function validateOutgoingUrl(rawUrl: unknown): UrlValidationResult {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { allowed: false, reason: 'URL is required' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { allowed: false, reason: 'Malformed URL' };
  }

  // 1. Enforce HTTP / HTTPS protocol
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { allowed: false, reason: `Unsupported protocol: ${parsed.protocol} (only http and https allowed)` };
  }

  // 2. Normalize and inspect hostname
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (!hostname) {
    return { allowed: false, reason: 'Missing hostname in URL' };
  }

  if (DISALLOWED_HOSTNAMES.has(hostname)) {
    return { allowed: false, reason: `Direct access to '${hostname}' is prohibited` };
  }

  if (DISALLOWED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return { allowed: false, reason: `Internal domain '${hostname}' is prohibited` };
  }

  // 3. Inspect IP literals
  const ipVersion = isIP(hostname);
  if (ipVersion === 4 && isPrivateOrReservedIPv4(hostname)) {
    return { allowed: false, reason: `Target IP '${hostname}' is in a private/restricted address range` };
  }
  if (ipVersion === 6 && isPrivateOrReservedIPv6(hostname)) {
    return { allowed: false, reason: `Target IPv6 '${hostname}' is in a private/restricted address range` };
  }

  return { allowed: true, url: parsed };
}
