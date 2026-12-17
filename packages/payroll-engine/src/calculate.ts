import { Money } from "./money";
import { periodsPerYear, type PayFrequency } from "./periods";
import { ratesForPayDate, type YearRates } from "./rates";
import {
  cpp2Contribution,
  cppBasePortion,
  cppContribution,
  eiPremium,
  enhancedCppDeduction,
} from "./contributions";
import { annualFederalTax, annualOntarioTax, type AnnualCredits, type Claim, type TaxFactors } from "./tax";

type Amount = string | number;

export interface PayPeriodInput {
  /** Pay date (YYYY-MM-DD). Selects the tax year's rates. */
  payDate: string;
  frequency: PayFrequency;
  /** 53 (weekly) or 27 (biweekly) in years with an extra pay date */
  periodsInYear?: number;
  /** Province of employment. Only Ontario is supported so far. */
  province: "ON";

  /** I: regular (periodic) gross pay this period, incl. taxable benefits and overtime */
  regularPay: Amount;
  /** B: non-periodic payment this period (bonus, retro pay, vacation paid out) */
  nonPeriodicPay?: Amount;
  /** Pensionable earnings, if different from regular + non-periodic (e.g. some benefits) */
  pensionableOverride?: Amount;
  /** Insurable earnings, if different from regular + non-periodic */
  insurableOverride?: Amount;

  /** Per-period deductions that reduce taxable income */
  deductions?: {
    /** F: RPP/RRSP/PRPP contributions deducted from regular pay */
    retirement?: Amount;
    /** U1: union dues */
    unionDues?: Amount;
    /** F3: RPP/RRSP deducted from the non-periodic payment */
    retirementFromNonPeriodic?: Amount;
  };

  /** Employee's TD1 choices */
  td1?: {
    federal?: Claim;
    ontario?: Claim;
    /** L: extra tax per period requested by the employee */
    additionalTax?: Amount;
    /** HD: annual prescribed zone deduction */
    prescribedZone?: Amount;
    /** F1: annual deductions authorized by CRA (e.g. childcare, support) */
    authorizedAnnualDeductions?: Amount;
    /** Y factor: number of dependants for the Ontario tax reduction */
    ontarioReductionDependants?: number;
  };

  exemptions?: { cpp?: boolean; ei?: boolean };
  /** PM: months CPP applies this year (default 12) */
  cppMonths?: number;

  /** Year-to-date amounts with this employer, before this pay */
  ytd?: {
    pensionable?: Amount; // PIYTD
    cpp?: Amount; // D
    cpp2?: Amount; // D2
    ei?: Amount; // D1
    /** B1: non-periodic payments paid earlier this year */
    nonPeriodicPay?: Amount;
    /** F4: retirement contributions from those earlier non-periodic payments */
    retirementFromNonPeriodic?: Amount;
    /** F5BYTD: enhanced CPP attributed to earlier non-periodic payments */
    enhancedCppOnNonPeriodic?: Amount;
  };
}

export interface PayPeriodResult {
  taxYear: number;
  periods: number;
  gross: Money;
  cpp: Money;
  cpp2: Money;
  ei: Money;
  federalTax: Money;
  provincialTax: Money;
  totalTax: Money;
  /** Employee deductions withheld (CPP + CPP2 + EI + tax + retirement + union dues) */
  totalDeductions: Money;
  net: Money;
  employer: { cpp: Money; cpp2: Money; ei: Money };
  /** Every intermediate CRA factor, for audit and "explain this paystub" */
  factors: TaxFactors;
}

const m = (x: Amount | undefined) => Money.of(x ?? 0);

/** Calculates source deductions for one pay, following CRA T4127 Option 1. */
export function calculatePayPeriod(input: PayPeriodInput): PayPeriodResult {
  if (input.province !== "ON") throw new Error(`Province ${input.province} is not supported yet`);
  const rates = ratesForPayDate(input.payDate);
  const P = periodsPerYear(input.frequency, input.periodsInYear);
  const pm = input.cppMonths ?? 12;

  const I = m(input.regularPay);
  const B = m(input.nonPeriodicPay);
  if (I.isNegative() || B.isNegative()) throw new Error("Pay amounts cannot be negative");
  const gross = I.plus(B);
  const PI = input.pensionableOverride !== undefined ? m(input.pensionableOverride) : gross;
  const IE = input.insurableOverride !== undefined ? m(input.insurableOverride) : gross;

  const F = m(input.deductions?.retirement);
  const U1 = m(input.deductions?.unionDues);
  const F3 = m(input.deductions?.retirementFromNonPeriodic);
  const HD = m(input.td1?.prescribedZone);
  const F1 = m(input.td1?.authorizedAnnualDeductions);
  const L = m(input.td1?.additionalTax);
  const federalClaim = input.td1?.federal ?? { kind: "basic" };
  const ontarioClaim = input.td1?.ontario ?? { kind: "basic" };
  const dependants = input.td1?.ontarioReductionDependants ?? 0;

  const ytd = {
    pi: m(input.ytd?.pensionable), d: m(input.ytd?.cpp), d2: m(input.ytd?.cpp2), d1: m(input.ytd?.ei),
    b1: m(input.ytd?.nonPeriodicPay), f4: m(input.ytd?.retirementFromNonPeriodic),
    f5bYtd: m(input.ytd?.enhancedCppOnNonPeriodic),
  };

  // ── CPP, CPP2, EI ──
  const cppBase = { periods: P, months: pm, ytdCpp: ytd.d, ytdCpp2: ytd.d2, ytdPensionable: ytd.pi };
  const cppExempt = input.exemptions?.cpp ?? false;
  const eiExempt = input.exemptions?.ei ?? false;
  const C = cppExempt ? Money.zero() : cppContribution(rates, { ...cppBase, pensionable: PI, hasPeriodicPay: I.gt(0) });
  const C2 = cppExempt ? Money.zero() : cpp2Contribution(rates, { ...cppBase, pensionable: PI, hasPeriodicPay: I.gt(0) });
  const EI = eiExempt ? Money.zero() : eiPremium(rates, IE, ytd.d1);

  // Split CPP/EI between regular and non-periodic pay (needed for credits and F5A/F5B).
  const regularShare = PI.gt(0) && B.gt(0) ? I.dividedBy(PI).min(1) : Money.of(1);
  const cRegular = B.isZero() || cppExempt
    ? C
    : cppContribution(rates, { ...cppBase, pensionable: PI.times(regularShare).toCents(), hasPeriodicPay: I.gt(0) });
  const eiRegular = B.isZero() || eiExempt ? EI : eiPremium(rates, IE.times(regularShare).toCents(), ytd.d1);
  const cNonPeriodic = C.minus(cRegular).floorZero();
  const eiNonPeriodic = EI.minus(eiRegular).floorZero();

  // F5, F5A, F5B: enhanced CPP deducted from income, split between regular and non-periodic pay.
  // Each is rounded to the cent, matching CRA's worked examples.
  const F5 = enhancedCppDeduction(rates, C, C2);
  const F5A = PI.gt(0) ? F5.times(PI.minus(B).floorZero()).dividedBy(PI).toCents() : Money.zero();
  const F5B = PI.gt(0) ? F5.times(B).dividedBy(PI).toCents() : Money.zero();

  // ── Annual credits for K2 (CPP base + EI), capped at the annual maximums ──
  const monthsFactor = Money.of(pm).dividedBy(12);
  const maxBase = Money.of(rates.cpp.maxBaseContribution).times(monthsFactor);
  const maxC = Money.of(rates.cpp.maxContribution).times(monthsFactor).toCents();
  const maxEi = Money.of(rates.ei.maxEmployeePremium);
  const ytdBase = cppBasePortion(rates, ytd.d);
  const cppReachedMax = !cppExempt && ytd.d.plus(C).gte(maxC);
  const eiReachedMax = !eiExempt && ytd.d1.plus(EI).gte(maxEi);

  const credits = (includeNonPeriodic: boolean): AnnualCredits => {
    let cppCredit = cppBasePortion(rates, cRegular).times(P);
    let eiCredit = eiRegular.times(P);
    if (includeNonPeriodic) {
      cppCredit = cppCredit.plus(cppBasePortion(rates, cNonPeriodic));
      eiCredit = eiCredit.plus(eiNonPeriodic);
    }
    // CRA recommendation: use the greater of the annualized amount and YTD, and the full
    // maximum once the employee has reached it.
    cppCredit = cppReachedMax ? maxBase : cppCredit.max(ytdBase).min(maxBase);
    eiCredit = eiReachedMax ? maxEi : eiCredit.max(ytd.d1).min(maxEi);
    const employmentIncome = I.times(P).plus(includeNonPeriodic ? B : 0).plus(ytd.b1);
    return { cppBase: cppCredit, ei: eiCredit, employmentIncome };
  };

  // ── Annual taxable income (A) on regular pay ──
  const regularA = I.minus(F).minus(F5A).minus(U1).times(P).minus(HD).minus(F1);

  const annualTax = (a: Money, c: AnnualCredits) => {
    if (!a.gt(0)) return { t1: Money.zero(), t2: Money.zero(), factors: { A: a.toString() } as TaxFactors };
    const fed = annualFederalTax(rates, a, federalClaim, c, HD);
    const on = annualOntarioTax(rates, a, ontarioClaim, c, dependants);
    return { t1: fed.t1, t2: on.t2, factors: { A: a.toString(), ...fed.factors, ...on.factors } };
  };

  // Tax on regular pay: T = (T1 + T2) / P + L
  const regular = annualTax(regularA, credits(false));
  let federalTax = regular.t1.dividedBy(P).toCents();
  let provincialTax = regular.t2.dividedBy(P).toCents();
  const factors: TaxFactors = {
    taxYear: String(rates.year), P: String(P), I: I.toFixed2(), B: B.toFixed2(), PI: PI.toFixed2(), IE: IE.toFixed2(),
    C: C.toFixed2(), C2: C2.toFixed2(), EI: EI.toFixed2(), F5: F5.toString(), F5A: F5A.toString(), F5B: F5B.toString(),
    ...prefix("regular", regular.factors),
  };

  // Tax on a non-periodic payment: difference in annual tax with and without it (T4127 "TB").
  if (B.gt(0)) {
    const previous = ytd.b1.minus(ytd.f4).minus(ytd.f5bYtd).floorZero();
    const base = regularA.floorZero().plus(previous);
    const withB = base.plus(B.minus(F3).minus(F5B).floorZero());
    const taxWith = annualTax(withB, credits(true));
    const taxWithout = annualTax(base, credits(false));
    Object.assign(factors, prefix("withNonPeriodic", taxWith.factors), prefix("withoutNonPeriodic", taxWithout.factors));
    if (withB.lte(5000)) {
      // CRA: if annual income including the payment is $5,000 or less, withhold a flat 15%.
      federalTax = federalTax.plus(B.times("0.15").toCents());
      factors["nonPeriodicFlatRate"] = "0.15";
    } else {
      federalTax = federalTax.plus(taxWith.t1.minus(taxWithout.t1).floorZero());
      provincialTax = provincialTax.plus(taxWith.t2.minus(taxWithout.t2).floorZero());
    }
  }

  federalTax = federalTax.plus(L).toCents();
  provincialTax = provincialTax.toCents();
  const totalTax = federalTax.plus(provincialTax);
  const totalDeductions = C.plus(C2).plus(EI).plus(totalTax).plus(F).plus(F3).plus(U1);
  factors["L"] = L.toFixed2();

  return {
    taxYear: rates.year,
    periods: P,
    gross,
    cpp: C,
    cpp2: C2,
    ei: EI,
    federalTax,
    provincialTax,
    totalTax,
    totalDeductions,
    net: gross.minus(totalDeductions),
    employer: {
      cpp: C,
      cpp2: C2,
      ei: EI.times(rates.ei.employerMultiplier).toCents(),
    },
    factors,
  };
}

function prefix(p: string, f: TaxFactors): TaxFactors {
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [`${p}.${k}`, v]));
}

export type { YearRates };
