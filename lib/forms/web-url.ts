/**
 * A form's thank-you redirect must be an ordinary web address. Anything else, such as a
 * javascript: or data: URL, would run code or show a forged page on the visitor's site.
 */
export function webUrlOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!url) return null;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export const FORM_TYPES: ReadonlySet<string> = new Set(['INLINE', 'MODAL', 'SLIDE_IN']);

/** Why a form's redirect or type can't be saved, or null when both are fine (or not given). */
export function formFieldError(body: { redirectUrl?: unknown; type?: unknown }): string | null {
  const { redirectUrl, type } = body;
  if (redirectUrl !== undefined && redirectUrl !== null && redirectUrl !== '' && !webUrlOrNull(redirectUrl)) {
    return 'The redirect must be a web address starting with http:// or https://.';
  }
  if (type !== undefined && type !== null && type !== '' && !(typeof type === 'string' && FORM_TYPES.has(type))) {
    return 'The form type must be INLINE, MODAL or SLIDE_IN.';
  }
  return null;
}
