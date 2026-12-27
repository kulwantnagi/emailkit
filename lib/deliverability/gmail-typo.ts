/**
 * Gmail is the address people mistype most. A fixed list of typos misses most of them, so this
 * catches every domain one keystroke away from gmail.com instead: a letter missing, added,
 * changed or swapped in "gmail", in ".com", or in both, and a dot that is missing, doubled,
 * left at the end or typed as a comma.
 */

/** Real mail domains one keystroke from "gmail" that must never be "corrected". */
const REAL_NAMES = new Set(['mail', 'email', 'ymail']);

/** Edits between two short words: letters missing, added, changed, or two side by side swapped. */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

const isGmailName = (name: string) => name === 'gmail' || (distance(name, 'gmail') === 1 && !REAL_NAMES.has(name));

/** "gmail.com" when the domain is a misspelling of it, otherwise null. */
export function suggestGmail(domain: string): string | null {
  // A gmail.com typo is short; anything longer is not one, and is not worth comparing.
  if (domain.length > 16) return null;
  const d = domain.toLowerCase().trim().replace(/,/g, '.').replace(/\.{2,}/g, '.').replace(/\.+$/, '');
  if (domain === 'gmail.com') return null;
  const labels = d.split('.');
  let fixed = false;
  if (labels.length === 1) {
    // No dot at all: "gmailcom", "gmail", "gmial".
    fixed = distance(d, 'gmailcom') <= 1 || isGmailName(d) || (d.endsWith('com') && isGmailName(d.slice(0, -3)));
  } else if (labels.length === 2) {
    const [name, tld] = labels;
    fixed = isGmailName(name) && distance(tld, 'com') <= 1;
  }
  return fixed ? 'gmail.com' : null;
}
