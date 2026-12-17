import type { PayFrequency } from "@payroll/db";

const DAY = 86_400_000;
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));

/** Engine frequency name for a DB pay frequency. */
export function engineFrequency(f: PayFrequency) {
  return ({ WEEKLY: "weekly", BIWEEKLY: "biweekly", SEMIMONTHLY: "semimonthly", MONTHLY: "monthly" } as const)[f];
}

/**
 * A sensible default work period for a pay date: for weekly/biweekly, the period
 * ends 5 days before pay day; semi-monthly is the 1st–15th or 16th–end; monthly is the month.
 */
export function suggestPeriod(payDate: Date, f: PayFrequency): { start: Date; end: Date } {
  const y = payDate.getUTCFullYear(), m = payDate.getUTCMonth(), d = payDate.getUTCDate();
  if (f === "MONTHLY") return { start: utc(y, m, 1), end: utc(y, m + 1, 0) };
  if (f === "SEMIMONTHLY") return d <= 15 ? { start: utc(y, m, 1), end: utc(y, m, 15) } : { start: utc(y, m, 16), end: utc(y, m + 1, 0) };
  const days = f === "WEEKLY" ? 7 : 14;
  const end = new Date(payDate.getTime() - 5 * DAY);
  return { start: new Date(end.getTime() - (days - 1) * DAY), end };
}

/** Regular remitters pay CRA by the 15th of the month after the pay date. */
export function remittanceDueDate(payDate: Date): Date {
  return utc(payDate.getUTCFullYear(), payDate.getUTCMonth() + 1, 15);
}
