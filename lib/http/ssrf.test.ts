import { describe, expect, it } from 'vitest';
import { validateOutgoingUrl } from './ssrf';

describe('validateOutgoingUrl (SSRF Prevention)', () => {
  it('blocks loopback and localhost targets', () => {
    expect(validateOutgoingUrl('http://localhost:3000/api').allowed).toBe(false);
    expect(validateOutgoingUrl('http://127.0.0.1:8080').allowed).toBe(false);
    expect(validateOutgoingUrl('http://127.0.0.2').allowed).toBe(false);
    expect(validateOutgoingUrl('http://[::1]/').allowed).toBe(false);
    expect(validateOutgoingUrl('http://app.localhost/secret').allowed).toBe(false);
  });

  it('blocks cloud metadata IP 169.254.169.254 and hostnames', () => {
    expect(validateOutgoingUrl('http://169.254.169.254/latest/meta-data/').allowed).toBe(false);
    expect(validateOutgoingUrl('http://169.254.0.1/').allowed).toBe(false);
    expect(validateOutgoingUrl('http://metadata.google.internal/').allowed).toBe(false);
    expect(validateOutgoingUrl('http://instance-data/').allowed).toBe(false);
  });

  it('blocks private RFC 1918 networks', () => {
    expect(validateOutgoingUrl('http://10.0.0.1/admin').allowed).toBe(false);
    expect(validateOutgoingUrl('http://172.16.0.5/status').allowed).toBe(false);
    expect(validateOutgoingUrl('http://172.31.255.255/').allowed).toBe(false);
    expect(validateOutgoingUrl('http://192.168.1.1/').allowed).toBe(false);
    expect(validateOutgoingUrl('http://192.168.0.100:8000/').allowed).toBe(false);
  });

  it('blocks internal/local domain names and unsupported protocols', () => {
    expect(validateOutgoingUrl('http://server.local/').allowed).toBe(false);
    expect(validateOutgoingUrl('http://db.internal:5432/').allowed).toBe(false);
    expect(validateOutgoingUrl('file:///etc/passwd').allowed).toBe(false);
    expect(validateOutgoingUrl('gopher://127.0.0.1:6379/').allowed).toBe(false);
    expect(validateOutgoingUrl('javascript:alert(1)').allowed).toBe(false);
  });

  it('allows safe public HTTPS webhooks and APIs', () => {
    expect(validateOutgoingUrl('https://hooks.zapier.com/hooks/catch/123/abc').allowed).toBe(true);
    expect(validateOutgoingUrl('https://api.slack.com/webhook/test').allowed).toBe(true);
    expect(validateOutgoingUrl('https://example.com/webhook').allowed).toBe(true);
    expect(validateOutgoingUrl('http://webhook.site/abc-123').allowed).toBe(true);
  });
});
