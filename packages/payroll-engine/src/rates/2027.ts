import type { YearRates } from "./types";

// Source: CRA T4127, 124th edition, effective January 1, 2027 (Chapter 4, 6, 7, 8).
// Note the CPP base rate drops to 4.75% (total 5.75%) in 2027.
export const RATES_2027: YearRates = {
  year: 2027,
  source: "T4127 effective 2027-01-01",
  cpp: {
    ympe: "76700.00",
    yampe: "87400.00",
    basicExemption: "3500.00",
    baseRate: "0.0475",
    firstAdditionalRate: "0.0100",
    totalRate: "0.0575",
    maxContribution: "4209.00",
    maxBaseContribution: "3477.00",
    cpp2Rate: "0.04",
    maxCpp2Contribution: "428.00",
  },
  ei: {
    maxInsurableEarnings: "70800.00",
    employeeRate: "0.0164",
    maxEmployeePremium: "1161.12",
    employerMultiplier: "1.4",
  },
  federal: {
    brackets: [
      { from: "0", rate: "0.14", constant: "0" },
      { from: "60044", rate: "0.205", constant: "3903" },
      { from: "120088", rate: "0.26", constant: "10508" },
      { from: "186157", rate: "0.29", constant: "16092" },
      { from: "265203", rate: "0.33", constant: "26701" },
    ],
    lowestRate: "0.14",
    bpa: { max: "16879", min: "15214", phaseOutStart: "186157", phaseOutEnd: "265203" },
    canadaEmploymentAmount: "1540",
    claimCodes: [
      { code: 0, amount: "0" }, { code: 1, amount: "16879.00" }, { code: 2, amount: "18332.50" },
      { code: 3, amount: "21239.50" }, { code: 4, amount: "24146.50" }, { code: 5, amount: "27053.50" },
      { code: 6, amount: "29960.50" }, { code: 7, amount: "32867.50" }, { code: 8, amount: "35774.50" },
      { code: 9, amount: "38681.50" }, { code: 10, amount: "41588.50" },
    ],
  },
  ontario: {
    brackets: [
      { from: "0", rate: "0.0505", constant: "0" },
      { from: "55023", rate: "0.0915", constant: "2256" },
      { from: "110049", rate: "0.1116", constant: "4468" },
      { from: "150000", rate: "0.1216", constant: "5968" },
      { from: "220000", rate: "0.1316", constant: "8168" },
    ],
    basicPersonalAmount: "13261",
    claimCodes: [
      { code: 0, amount: "0" }, { code: 1, amount: "13261.00" }, { code: 2, amount: "14689.50" },
      { code: 3, amount: "17546.50" }, { code: 4, amount: "20403.50" }, { code: 5, amount: "23260.50" },
      { code: 6, amount: "26117.50" }, { code: 7, amount: "28974.50" }, { code: 8, amount: "31831.50" },
      { code: 9, amount: "34688.50" }, { code: 10, amount: "37545.50" },
    ],
    surtax: { threshold1: "5940", rate1: "0.20", threshold2: "7603", rate2: "0.36" },
    taxReduction: { basicAmount: "306", perDependant: "566" },
  },
};
