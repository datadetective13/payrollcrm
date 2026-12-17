import { RATES_2026 } from "./2026";
import { RATES_2027 } from "./2027";
import type { YearRates } from "./types";

export type { YearRates, Bracket, ClaimCode, OntarioRates } from "./types";

// Payroll deductions are based on the PAY DATE, not the work period: a pay dated
// 2027-01-02 for December work uses 2027 rates (CRA rule).
const BY_YEAR: Record<number, YearRates> = { 2026: RATES_2026, 2027: RATES_2027 };

export const SUPPORTED_YEARS = Object.keys(BY_YEAR).map(Number);

export function ratesForPayDate(payDate: Date | string): YearRates {
  const year = typeof payDate === "string" ? Number(payDate.slice(0, 4)) : payDate.getUTCFullYear();
  const rates = BY_YEAR[year];
  if (!rates) throw new Error(`No payroll rates loaded for ${year}. Supported: ${SUPPORTED_YEARS.join(", ")}`);
  return rates;
}
