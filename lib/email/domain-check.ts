/**
 * Checks the DNS records that tell mailbox providers your emails are genuine:
 * SPF, DKIM and DMARC for the domain you send from. Without them, Gmail and Yahoo
 * reject or spam-folder bulk mail.
 */
import type { SesAccount, SesIdentity } from '@/lib/email/ses-account';

/** 'warn' is a recommendation: emails still pass without it. */
export type CheckState = 'pass' | 'warn' | 'fail' | 'unknown';

export interface DomainCheckItem {
  key: 'spf' | 'dkim' | 'dmarc' | 'mailfrom' | 'account';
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
async function queryDoh(name: string, type: 'TXT' | 'CNAME' | 'MX' | 'A' | 'AAAA', signal?: AbortSignal): Promise<any> {
  const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, {
    headers: { accept: 'application/dns-json' },
    signal,
  });
  if (!res.ok) throw new Error(`DNS lookup failed (${res.status})`);
  const data: any = await res.json();
  // SERVFAIL, REFUSED and the like arrive as HTTP 200 with no answer. Only NOERROR (0) and
  // NXDOMAIN (3) say anything about which records exist.
  if (data.Status !== 0 && data.Status !== 3) throw new Error(`DNS lookup failed (status ${data.Status})`);
  return data;
}

export const lookupViaDoh: DnsLookup = async (name, type) => {
  const data = await queryDoh(name, type);
  const wanted = type === 'TXT' ? 16 : 5;
  return (data.Answer || []).filter((a: any) => a.type === wanted).map((a: any) => unquote(String(a.data)));
};

/**
 * Whether a domain has a mail server. A null MX ("0 .") says it takes no mail. With no MX at all,
 * an address record still receives mail (RFC 5321). Throws when DNS gives no answer either way.
 */
export async function lookupMxViaDoh(domain: string, signal?: AbortSignal): Promise<boolean> {
  const mx = await queryDoh(domain, 'MX', signal);
  if (mx.Status === 3) return false;
  const records = (mx.Answer || []).filter((a: any) => a.type === 15);
  if (records.length > 0) return records.some((a: any) => !/^\d+\s+\.$/.test(String(a.data).trim()));
  for (const [type, code] of [['A', 1], ['AAAA', 28]] as const) {
    const data = await queryDoh(domain, type, signal);
    if ((data.Answer || []).some((a: any) => a.type === code)) return true;
  }
  return false;
}

/** What Amazon SES answered for the sending domain and the account. */
export interface SesData {
  identity: SesIdentity | { error: string };
  account: SesAccount | { error: string };
}

/** Turns an SES error into copy safe for the browser; the raw text (ARNs, account ids) is only logged. */
function sesErrorDetail(error: string, permission: string, what: string): string {
  console.warn(`[domain-check] ${error}`);
  if (/^Amazon SES AccessDenied|not authorized to perform/i.test(error)) {
    return `Amazon SES refused the request: the access key needs ${permission}`;
  }
  if (error.startsWith('Amazon SES NotFoundException')) return 'This domain is not set up as an identity in Amazon SES';
  return `Could not read the ${what} from Amazon SES. Try again in a moment.`;
}

const SES_DKIM_PROBLEMS: Record<Exclude<SesIdentity['dkim'], 'SUCCESS'>, string> = {
  PENDING: 'DKIM is still being verified by Amazon SES. Add the 3 CNAME records SES gave you.',
  NOT_STARTED: 'DKIM is not set up in Amazon SES. Turn on Easy DKIM for this domain and add the 3 CNAME records SES gives you.',
  TEMPORARY_FAILURE: 'Amazon SES could not check DKIM just now. Make sure the 3 CNAME records are in your DNS, then check again.',
  FAILED: 'Amazon SES could not verify DKIM. Fix the 3 CNAME records in your DNS, then retry verification in the SES console.',
};

/** The DKIM, MAIL FROM and account items as Amazon SES reports them. */
function sesChecks(domain: string, { identity, account }: SesData) {
  const item = (key: DomainCheckItem['key'], label: string, state: CheckState, detail: string): DomainCheckItem => ({
    key,
    label,
    state,
    detail,
  });

  let dkim: DomainCheckItem;
  let mailfrom: DomainCheckItem;
  if ('error' in identity) {
    const detail = sesErrorDetail(identity.error, 'ses:GetEmailIdentity', 'domain');
    dkim = item('dkim', 'DKIM', 'unknown', detail);
    mailfrom = item('mailfrom', 'MAIL FROM', 'unknown', detail);
  } else {
    const problem = identity.dkim === 'SUCCESS' ? '' : SES_DKIM_PROBLEMS[identity.dkim];
    dkim = !identity.dkimSigning
      ? item('dkim', 'DKIM', 'fail', 'DKIM signing is turned off for this identity in Amazon SES. Turn it on in the SES console.')
      : !identity.verified
      ? item('dkim', 'DKIM', 'fail', `${domain} is not verified in Amazon SES. ${problem || 'Check the identity in the SES console.'}`)
      : problem
        ? item('dkim', 'DKIM', 'fail', problem)
        : item('dkim', 'DKIM', 'pass', `Amazon SES has verified DKIM for ${domain}.`);

    const { mailFromDomain, mailFromStatus } = identity;
    mailfrom = !mailFromDomain
      ? item(
          'mailfrom',
          'MAIL FROM',
          'warn',
          `No custom MAIL FROM domain, so SPF does not count towards DMARC. Recommended: set one, such as mail.${domain}, on the identity in the SES console.`
        )
      : mailFromStatus !== 'SUCCESS'
        ? item('mailfrom', 'MAIL FROM', 'warn', `${mailFromDomain} is not verified yet. Add the MX and TXT records SES gave you.`)
        : item('mailfrom', 'MAIL FROM', 'pass', `Sending from ${mailFromDomain}.`);
  }

  let status: DomainCheckItem;
  if ('error' in account) {
    status = item('account', 'SES account', 'unknown', sesErrorDetail(account.error, 'ses:GetAccount', 'account'));
  } else {
    const problems: string[] = [];
    if (!account.productionAccess) problems.push('Your SES account is in the sandbox: it can only send to verified addresses');
    if (account.enforcementStatus !== 'HEALTHY') {
      problems.push(
        `Amazon SES marks this account as ${account.enforcementStatus || 'not healthy'}. Check the reputation page in the SES console.`
      );
    }
    if (!account.sendingEnabled) {
      problems.push('Amazon SES has paused sending for this account. Check the account dashboard in the SES console.');
    }
    status = problems.length
      ? item('account', 'SES account', 'fail', problems.map((p, i) => (i < problems.length - 1 && !p.endsWith('.') ? `${p}.` : p)).join(' '))
      : item('account', 'SES account', 'pass', 'Production access is on and the account is healthy.');
  }

  return { dkim, mailfrom, account: status };
}

export async function checkSenderDomain(
  domain: string,
  provider: string,
  lookup: DnsLookup = lookupViaDoh,
  ses?: SesData
): Promise<DomainCheckItem[]> {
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

  if (provider === 'SES' && ses) {
    const fromSes = sesChecks(domain, ses);
    return [spf, fromSes.dkim, dmarc, fromSes.mailfrom, fromSes.account];
  }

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
