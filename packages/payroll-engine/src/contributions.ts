import { Money } from "./money";
import type { YearRates } from "./rates";

// CPP, CPP2 and EI per T4127 Chapters 6 and 7. Each result is rounded to the cent.

export interface CppInput {
  /** Pensionable earnings this period (regular + non-periodic) */
  pensionable: Money;
  /** True when the period includes regular (periodic) pay: only then is the basic exemption given */
  hasPeriodicPay: boolean;
  periods: number;
  /** Months in the year CPP applies (PM), 12 unless the employee turns 18/70 or files a CPT30 */
  months: number;
  /** Year-to-date before this period */
  ytdCpp: Money; // D
  ytdCpp2: Money; // D2
  ytdPensionable: Money; // PIYTD
}

/** CRA truncates the per-period exemption to the cent (Table 6.1: biweekly 134.61, monthly 291.66). */
export function basicExemptionPerPeriod(rates: YearRates, periods: number): Money {
  return Money.of(rates.cpp.basicExemption).dividedBy(periods).truncateCents();
}

export function cppContribution(rates: YearRates, i: CppInput): Money {
  const monthsFactor = Money.of(i.months).dividedBy(12);
  const remainingMax = Money.of(rates.cpp.maxContribution).times(monthsFactor).minus(i.ytdCpp);
  const exemption = i.hasPeriodicPay ? basicExemptionPerPeriod(rates, i.periods) : Money.zero();
  const onEarnings = Money.of(rates.cpp.totalRate).times(i.pensionable.minus(exemption)).toCents();
  return onEarnings.min(remainingMax).toCents().floorZero();
}

export function cpp2Contribution(rates: YearRates, i: CppInput): Money {
  const monthsFactor = Money.of(i.months).dividedBy(12);
  const remainingMax = Money.of(rates.cpp.maxCpp2Contribution).times(monthsFactor).minus(i.ytdCpp2);
  const w = i.ytdPensionable.max(Money.of(rates.cpp.ympe).times(monthsFactor));
  const onEarnings = i.ytdPensionable.plus(i.pensionable).minus(w).times(rates.cpp.cpp2Rate).toCents();
  return onEarnings.min(remainingMax).toCents().floorZero();
}

export function eiPremium(rates: YearRates, insurable: Money, ytdEi: Money): Money {
  const remainingMax = Money.of(rates.ei.maxEmployeePremium).minus(ytdEi);
  const onEarnings = Money.of(rates.ei.employeeRate).times(insurable).toCents();
  return onEarnings.min(remainingMax).floorZero();
}

/** Base-CPP part of a contribution, used for the K2 tax credit: C × (base rate / total rate). Not rounded. */
export function cppBasePortion(rates: YearRates, c: Money): Money {
  return c.times(rates.cpp.baseRate).dividedBy(rates.cpp.totalRate);
}

/**
 * F5: enhanced CPP (first additional + CPP2), deducted from income rather than credited.
 * Rounded to the cent, as in CRA's worked examples (T4127 "regular bonus" example: F5 = $34.33).
 */
export function enhancedCppDeduction(rates: YearRates, c: Money, c2: Money): Money {
  return c.times(rates.cpp.firstAdditionalRate).dividedBy(rates.cpp.totalRate).toCents().plus(c2);
}
