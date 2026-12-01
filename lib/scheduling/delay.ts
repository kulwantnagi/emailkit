/** Delay arithmetic shared by sequences, event rules and workflow delay steps. */

const MINUTE = 60 * 1000;
const UNIT_MS = {
  minutes: MINUTE,
  hours: 60 * MINUTE,
  days: 24 * 60 * MINUTE,
  weeks: 7 * 24 * 60 * MINUTE,
} as const;

export type DelayUnit = keyof typeof UNIT_MS;

export function durationMs(amount: number, unit: string | undefined): number {
  const perUnit = UNIT_MS[(unit as DelayUnit) in UNIT_MS ? (unit as DelayUnit) : 'minutes'];
  return Math.max(0, Number(amount) || 0) * perUnit;
}

/** When a sequence step becomes due, counted from `from` (the previous send or enrollment). */
export function sequenceStepDueAt(step: { delayDays: number; delayHours: number } | null | undefined, from: Date): Date {
  if (!step) return from;
  return new Date(from.getTime() + durationMs(step.delayDays, 'days') + durationMs(step.delayHours, 'hours'));
}
