import { Money } from "./money";
import type { Bracket, YearRates } from "./rates";

// Annual federal (T1) and Ontario (T2) tax on annual taxable income A,
// per T4127 Chapter 4, Option 1, Steps 2 to 5.
//
// Rounding (T4127 Chapter 1, "Rounding procedures"): only the per-period tax, CPP and EI
// are rounded to the cent. Intermediate factors (K1, K2, T3, T4, ...) are NOT rounded.
// The one exception is the reduced federal basic personal amount, which CRA rounds explicitly.

export type Claim =
  | { kind: "basic" } // no TD1 filed or claim code 1: basic personal amount
  | { kind: "amount"; amount: string } // TD1 "Total claim amount"
  | { kind: "claimCode"; code: number } // claim code from CRA tables (0 to 10)
  | { kind: "none" }; // claim code 0 (e.g. second employer)

export interface AnnualCredits {
  /** Annual base CPP contributions eligible for the credit (before multiplying by the rate) */
  cppBase: Money;
  /** Annual EI premiums eligible for the credit */
  ei: Money;
  /** Annual employment income, for the Canada employment amount (K4) */
  employmentIncome: Money;
}

export interface TaxFactors {
  [name: string]: string;
}

function bracketFor(brackets: Bracket[], a: Money): Bracket {
  let found = brackets[0]!;
  for (const b of brackets) if (a.gte(b.from)) found = b;
  return found;
}

/** Federal BPA, reduced between the phase-out thresholds (NI = A + HD). Rounded half up to the cent. */
export function federalBasicPersonalAmount(rates: YearRates, netIncome: Money): Money {
  const { max, min, phaseOutStart, phaseOutEnd } = rates.federal.bpa;
  if (netIncome.lte(phaseOutStart)) return Money.of(max);
  if (netIncome.gte(phaseOutEnd)) return Money.of(min);
  const reduction = netIncome
    .minus(phaseOutStart)
    .times(Money.of(max).minus(min).dividedBy(Money.of(phaseOutEnd).minus(phaseOutStart)));
  return Money.of(max).minus(reduction).toCents();
}

function claimAmount(claim: Claim, table: { code: number; amount: string }[], basic: Money): Money {
  switch (claim.kind) {
    case "basic":
      return basic;
    case "none":
      return Money.zero();
    case "amount":
      return Money.of(claim.amount);
    case "claimCode": {
      if (claim.code === 1) return basic;
      const row = table.find((r) => r.code === claim.code);
      if (!row) throw new Error(`Unknown claim code ${claim.code}`);
      return Money.of(row.amount);
    }
  }
}

export function annualFederalTax(
  rates: YearRates,
  a: Money,
  claim: Claim,
  credits: AnnualCredits,
  hd: Money = Money.zero(),
): { t1: Money; factors: TaxFactors } {
  const f = rates.federal;
  const low = f.lowestRate;
  const b = bracketFor(f.brackets, a);
  const tc = claimAmount(claim, f.claimCodes, federalBasicPersonalAmount(rates, a.plus(hd)));
  const k1 = Money.of(low).times(tc);
  const k2 = Money.of(low).times(credits.cppBase.plus(credits.ei));
  const k4 = Money.of(low).times(credits.employmentIncome.min(f.canadaEmploymentAmount));
  const t3 = Money.of(b.rate).times(a).minus(b.constant).minus(k1).minus(k2).minus(k4).floorZero();
  // Outside Quebec, with no labour-sponsored fund credit: T1 = T3.
  const t1 = t3;
  return {
    t1,
    factors: {
      "federal.R": b.rate, "federal.K": b.constant, "federal.TC": tc.toString(),
      "federal.K1": k1.toString(), "federal.K2": k2.toString(), "federal.K4": k4.toString(),
      "federal.T3": t3.toString(), "federal.T1": t1.toString(),
    },
  };
}

export function annualOntarioTax(
  rates: YearRates,
  a: Money,
  claim: Claim,
  credits: AnnualCredits,
  dependantsForReduction = 0,
): { t2: Money; factors: TaxFactors } {
  const on = rates.ontario;
  const low = on.brackets[0]!.rate;
  const b = bracketFor(on.brackets, a);
  const tcp = claimAmount(claim, on.claimCodes, Money.of(on.basicPersonalAmount));
  const k1p = Money.of(low).times(tcp);
  const k2p = Money.of(low).times(credits.cppBase.plus(credits.ei));
  const t4 = Money.of(b.rate).times(a).minus(b.constant).minus(k1p).minus(k2p).floorZero();

  // V1: Ontario surtax
  const { threshold1, rate1, threshold2, rate2 } = on.surtax;
  let v1 = Money.zero();
  if (t4.gt(threshold1)) v1 = v1.plus(t4.minus(threshold1).times(rate1));
  if (t4.gt(threshold2)) v1 = v1.plus(t4.minus(threshold2).times(rate2));

  // V2: Ontario Health Premium (not reduced by S)
  const v2 = ontarioHealthPremium(a);

  // S: Ontario tax reduction
  const y = Money.of(on.taxReduction.perDependant).times(dependantsForReduction);
  const t4v1 = t4.plus(v1);
  const s = t4v1.min(Money.of(on.taxReduction.basicAmount).plus(y).times(2).minus(t4v1)).floorZero();

  const t2 = t4.plus(v1).plus(v2).minus(s).floorZero();
  return {
    t2,
    factors: {
      "ontario.V": b.rate, "ontario.KP": b.constant, "ontario.TCP": tcp.toString(),
      "ontario.K1P": k1p.toString(), "ontario.K2P": k2p.toString(), "ontario.T4": t4.toString(),
      "ontario.V1": v1.toString(), "ontario.V2": v2.toString(), "ontario.S": s.toString(),
      "ontario.T2": t2.toString(),
    },
  };
}

/** Ontario Health Premium (V2). Thresholds are set in legislation and not indexed. */
export function ontarioHealthPremium(a: Money): Money {
  const tiers: [string, string, string, string, string][] = [
    // [over A, up to A, base, rate, cap]
    ["20000", "36000", "0", "0.06", "300"],
    ["36000", "48000", "300", "0.06", "450"],
    ["48000", "72000", "450", "0.25", "600"],
    ["72000", "200000", "600", "0.25", "750"],
  ];
  if (a.lte(20000)) return Money.zero();
  for (const [over, upTo, base, rate, cap] of tiers) {
    if (a.gt(over) && a.lte(upTo)) return Money.of(base).plus(a.minus(over).times(rate)).min(cap);
  }
  return Money.of(750).plus(a.minus(200000).times("0.25")).min(900);
}
