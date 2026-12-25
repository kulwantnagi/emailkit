/**
 * Checks the DNS records that tell mailbox providers your emails are genuine:
 * SPF, DKIM and DMARC for the domain you send from. Without them, Gmail and Yahoo
 * reject or spam-folder bulk mail.
 */

export type CheckState = 'pass' | 'fail' | 'unknown';

export interface DomainCheckItem {
  key: 'spf' | 'dkim' | 'dmarc';
  label: string;
  state: CheckState;
  detail: string;
}

/** Looks up DNS records of one type for a name; returns their text values. */
export type DnsLookup = (name: string, type: 'TXT' | 'CNAME') => Promise<string[]>;

// Where each provider publishes its DKIM key when you authenticate a domain with it.
const DKIM_SELECTORS: Record<string, string[]> = {
  BREVO: ['brevo1', 'brevo2', 'mail'],
  RESEND: ['resend'],
  SENDGRID: ['s1', 's2'],
};

export function domainOf(email: string): string | null {
  const domain = email.trim().toLowerCase().split('@')[1] || '';
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(domain) ? domain : null;
}

const unquote = (value: string) => value.replace(/^"|"$/g, '').replace(/"\s+"/g, '');

/** DNS over HTTPS through Cloudflare's public resolver. The hostname is fixed; only the name queried varies. */
export const lookupViaDoh: DnsLookup = async (name, type) => {
  const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
    headers: { accept: 'application/dns-json' },
  });
  if (!res.ok) throw new Error(`DNS lookup failed (${res.status})`);
  const data: any = await res.json();
  // SERVFAIL, REFUSED and the like arrive as HTTP 200 with no answer. Only NOERROR (0) and
  // NXDOMAIN (3) say anything about which records exist.
  if (data.Status !== 0 && data.Status !== 3) throw new Error(`DNS lookup failed (status ${data.Status})`);
  const wanted = type === 'TXT' ? 16 : 5;
  return (data.Answer || []).filter((a: any) => a.type === wanted).map((a: any) => unquote(String(a.data)));
};

export async function checkSenderDomain(domain: string, provider: string, lookup: DnsLookup = lookupViaDoh): Promise<DomainCheckItem[]> {
  const safe = async (name: string, type: 'TXT' | 'CNAME'): Promise<string[] | null> => {
    try {
      return await lookup(name, type);
    } catch {
      return null;
    }
  };

  // SPF
  const txt = await safe(domain, 'TXT');
  const spfRecords = (txt || []).filter((v) => v.toLowerCase().startsWith('v=spf1'));
  const spf: DomainCheckItem =
    txt === null
      ? { key: 'spf', label: 'SPF', state: 'unknown', detail: 'The DNS lookup failed. Try again in a moment.' }
      : spfRecords.length === 1
        ? { key: 'spf', label: 'SPF', state: 'pass', detail: spfRecords[0] }
        : spfRecords.length > 1
          ? { key: 'spf', label: 'SPF', state: 'fail', detail: `${domain} has ${spfRecords.length} SPF records. Only one is allowed; merge them.` }
          : { key: 'spf', label: 'SPF', state: 'fail', detail: `No SPF record found on ${domain}. Add the TXT record your email provider gives you.` };

  // DMARC
  // A subdomain without its own record inherits the policy of the domain above it.
  // Every parent down to two labels is tried, so brand.co.uk is found for news.brand.co.uk.
  const labels = domain.split('.');
  const dmarcNames = labels.slice(0, -1).map((_, i) => labels.slice(i).join('.'));
  let dmarcTxt: string[] | null = null;
  let dmarcRecord: string | undefined;
  for (const name of dmarcNames) {
    dmarcTxt = await safe(`_dmarc.${name}`, 'TXT');
    dmarcRecord = (dmarcTxt || []).find((v) => v.toLowerCase().startsWith('v=dmarc1'));
    if (dmarcRecord || dmarcTxt === null) break;
  }
  const policy = dmarcRecord?.match(/\bp=([a-z]+)/i)?.[1]?.toLowerCase();
  const dmarc: DomainCheckItem =
    dmarcTxt === null
      ? { key: 'dmarc', label: 'DMARC', state: 'unknown', detail: 'The DNS lookup failed. Try again in a moment.' }
      : dmarcRecord
        ? { key: 'dmarc', label: 'DMARC', state: 'pass', detail: `Policy: ${policy || 'not stated'}. ${dmarcRecord}` }
        : { key: 'dmarc', label: 'DMARC', state: 'fail', detail: `No DMARC record at _dmarc.${domain}. Gmail and Yahoo require one from bulk senders; "v=DMARC1; p=none" is the minimum.` };

  // DKIM
  const selectors = DKIM_SELECTORS[provider];
  let dkim: DomainCheckItem;
  if (!selectors) {
    dkim = {
      key: 'dkim',
      label: 'DKIM',
      state: 'unknown',
      detail:
        provider === 'SES'
          ? 'Amazon SES uses record names unique to your account, so this cannot be checked from here. Look for "DKIM: Verified" on the identity in the SES console.'
          : 'DKIM record names depend on your provider, so this cannot be checked from here. Check the domain status in your provider’s dashboard.',
    };
  } else {
    let found: string | null = null;
    let failedLookups = 0;
    for (const selector of selectors) {
      const name = `${selector}._domainkey.${domain}`;
      const records = [...((await safe(name, 'TXT')) ?? (failedLookups++, [])), ...((await safe(name, 'CNAME')) ?? [])];
      if (records.length > 0) {
        found = name;
        break;
      }
    }
    dkim = found
      ? { key: 'dkim', label: 'DKIM', state: 'pass', detail: `Found at ${found}.` }
      : failedLookups === selectors.length
        ? { key: 'dkim', label: 'DKIM', state: 'unknown', detail: 'The DNS lookup failed. Try again in a moment.' }
        : {
            key: 'dkim',
            label: 'DKIM',
            state: 'fail',
            detail: `No DKIM record found (looked for ${selectors.map((s) => `${s}._domainkey`).join(', ')}). Authenticate ${domain} in your provider’s dashboard and add the records it gives you.`,
          };
  }

  return [spf, dkim, dmarc];
}
