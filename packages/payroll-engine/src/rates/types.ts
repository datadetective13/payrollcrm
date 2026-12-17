// Shape of one year's payroll parameters, as published in CRA's T4127
// "Payroll Deductions Formulas" (Chapter 8 tables). All amounts are strings
// so they go into Money without float conversion.

export interface Bracket {
  /** Lower threshold of annual taxable income (A) */
  from: string;
  /** Tax rate (R or V) */
  rate: string;
  /** Constant (K or KP) */
  constant: string;
}

export interface ClaimCode {
  code: number;
  /** "Option 1" TC / TCP value used by CRA for this claim code */
  amount: string;
}

export interface OntarioRates {
  brackets: Bracket[];
  basicPersonalAmount: string;
  claimCodes: ClaimCode[];
  /** Ontario surtax V1: 20% over the first threshold, plus 36% over the second */
  surtax: { threshold1: string; rate1: string; threshold2: string; rate2: string };
  /** Ontario tax reduction S: basic amount, and Y amount per eligible dependant */
  taxReduction: { basicAmount: string; perDependant: string };
}

export interface YearRates {
  year: number;
  /** Which T4127 edition these values come from */
  source: string;
  cpp: {
    ympe: string;
    yampe: string;
    basicExemption: string;
    /** base rate (e.g. 0.0495) */
    baseRate: string;
    /** first additional rate (0.0100) */
    firstAdditionalRate: string;
    /** total employee rate = base + first additional (e.g. 0.0595) */
    totalRate: string;
    maxContribution: string;
    maxBaseContribution: string;
    cpp2Rate: string;
    maxCpp2Contribution: string;
  };
  ei: {
    maxInsurableEarnings: string;
    employeeRate: string;
    maxEmployeePremium: string;
    /** employer pays this multiple of the employee premium */
    employerMultiplier: string;
  };
  federal: {
    brackets: Bracket[];
    /** lowest rate, used for credits K1, K2, K4 */
    lowestRate: string;
    /** Basic personal amount: full amount, reduced amount, and the income range where it phases out */
    bpa: { max: string; min: string; phaseOutStart: string; phaseOutEnd: string };
    canadaEmploymentAmount: string;
    claimCodes: ClaimCode[];
  };
  ontario: OntarioRates;
}
