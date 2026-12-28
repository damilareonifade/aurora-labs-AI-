const YEAR_MS = 365 * 86_400_000;

/** Simple interest in whole kobo, rounded down. annualBps: 800 = 8% a year. */
export function interestKobo(principal: number, annualBps: number, from: Date, to: Date): number {
  const elapsed = Math.max(0, to.getTime() - from.getTime());
  return Math.floor((principal * annualBps * elapsed) / (10_000 * YEAR_MS));
}
