// Rewrites lib/deliverability/data/disposable-domains.ts from the CC0 list at
// github.com/disposable-email-domains/disposable-email-domains. Run: node scripts/update-disposable-domains.mjs
import { writeFileSync } from 'node:fs';

const REPO = 'disposable-email-domains/disposable-email-domains';
const FILE = 'disposable_email_blocklist.conf';
const SOURCE = `https://raw.githubusercontent.com/${REPO}/main/${FILE}`;

async function get(url, headers = {}) {
  const res = await fetch(url, { headers: { 'user-agent': 'emailkit', ...headers } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.text();
}

const commit = (await get(`https://api.github.com/repos/${REPO}/commits/main`, { accept: 'application/vnd.github.sha' })).trim();
// Fetch the file at that commit, so the header names exactly what was read.
const list = await get(SOURCE.replace('/main/', `/${commit}/`));
const domains = [...new Set(list.split('\n').map((l) => l.trim().toLowerCase()))]
  .filter((l) => /^[a-z0-9.-]+\.[a-z0-9-]+$/.test(l))
  .sort();
if (domains.length < 1000) throw new Error(`Only ${domains.length} domains read; the list looks wrong.`);

const out = `/**
 * Throwaway email domains. Generated: do not edit.
 *
 * Source: ${SOURCE}
 * Licence: CC0 1.0
 * Commit: ${commit}
 * Updated: ${new Date().toISOString().slice(0, 10)}
 * To refresh: node scripts/update-disposable-domains.mjs
 */
export const DISPOSABLE_DOMAINS: ReadonlySet<string> = new Set([
${domains.map((d) => `  '${d}',`).join('\n')}
]);
`;
writeFileSync(new URL('../lib/deliverability/data/disposable-domains.ts', import.meta.url), out);
console.log(`Wrote ${domains.length} domains from ${commit}`);
