export type PayFrequency = "weekly" | "biweekly" | "semimonthly" | "monthly";

const DEFAULT_PERIODS: Record<PayFrequency, number> = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };
const ALLOWED: Record<PayFrequency, number[]> = { weekly: [52, 53], biweekly: [26, 27], semimonthly: [24], monthly: [12] };

/**
 * Number of pay periods in the year (factor P). Weekly can be 53 and biweekly 27
 * in years with an extra pay date; CRA says to fix this at the start of the year.
 */
export function periodsPerYear(frequency: PayFrequency, override?: number): number {
  if (override === undefined) return DEFAULT_PERIODS[frequency];
  if (!ALLOWED[frequency].includes(override)) {
    throw new Error(`${override} pay periods is not valid for ${frequency} pay`);
  }
  return override;
}
