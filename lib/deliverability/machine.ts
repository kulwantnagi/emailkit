// Tells a scanner or link-preview fetch apart from a person, so it can be left out of open and click stats.
// A missing user agent counts as a machine: a person whose client strips it is not counted (fail-safe).
import { LIMITS } from './limits';

export type EventSignal = { userAgent: string | null; now?: number };

const MACHINE_UA = /bot|crawl|spider|preview|scan|proofpoint|mimecast|barracuda|safelinks|python|curl|wget|java\/|okhttp|go-http|headless/i;

export function isLikelyMachine(input: {
  userAgent: string | null;
  sentAt: Date;
  deliveredAt?: Date | null;
  now?: number;
}): boolean {
  const ua = input.userAgent?.trim();
  if (!ua || MACHINE_UA.test(ua)) return true;
  const start = (input.deliveredAt ?? input.sentAt).getTime();
  return (input.now ?? Date.now()) - start < LIMITS.SCANNER_WINDOW_MS;
}
