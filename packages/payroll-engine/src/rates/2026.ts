import type { YearRates } from "./types";

// Source: CRA T4127, 122nd edition, effective January 1, 2026 (Chapter 4, 6, 7, 8).
export const RATES_2026: YearRates = {
  year: 2026,
  source: "T4127 effective 2026-01-01",
  cpp: {
    ympe: "74600.00",
    yampe: "85000.00",
    basicExemption: "3500.00",
    baseRate: "0.0495",
    firstAdditionalRate: "0.0100",
    totalRate: "0.0595",
    maxContribution: "4230.45",
    maxBaseContribution: "3519.45",
    cpp2Rate: "0.04",
    maxCpp2Contribution: "416.00",
  },
  ei: {
    maxInsurableEarnings: "68900.00",
    employeeRate: "0.0163",
    maxEmployeePremium: "1123.07",
    employerMultiplier: "1.4",
  },
  federal: {
    brackets: [
      { from: "0", rate: "0.14", constant: "0" },
      { from: "58523", rate: "0.205", constant: "3804" },
      { from: "117045", rate: "0.26", constant: "10241" },
      { from: "181440", rate: "0.29", constant: "15685" },
      { from: "258482", rate: "0.33", constant: "26024" },
    ],
    lowestRate: "0.14",
    bpa: { max: "16452", min: "14829", phaseOutStart: "181440", phaseOutEnd: "258482" },
    canadaEmploymentAmount: "1501",
    claimCodes: [
      { code: 0, amount: "0" }, { code: 1, amount: "16452.00" }, { code: 2, amount: "17868.50" },
      { code: 3, amount: "20701.50" }, { code: 4, amount: "23534.50" }, { code: 5, amount: "26367.50" },
      { code: 6, amount: "29200.50" }, { code: 7, amount: "32033.50" }, { code: 8, amount: "34866.50" },
      { code: 9, amount: "37699.50" }, { code: 10, amount: "40532.50" },
    ],
  },
  ontario: {
    brackets: [
      { from: "0", rate: "0.0505", constant: "0" },
      { from: "53891", rate: "0.0915", constant: "2210" },
      { from: "107785", rate: "0.1116", constant: "4376" },
      { from: "150000", rate: "0.1216", constant: "5876" },
      { from: "220000", rate: "0.1316", constant: "8076" },
    ],
    basicPersonalAmount: "12989",
    claimCodes: [
      { code: 0, amount: "0" }, { code: 1, amount: "12989.00" }, { code: 2, amount: "14388.00" },
      { code: 3, amount: "17186.00" }, { code: 4, amount: "19984.00" }, { code: 5, amount: "22782.00" },
      { code: 6, amount: "25580.00" }, { code: 7, amount: "28378.00" }, { code: 8, amount: "31176.00" },
      { code: 9, amount: "33974.00" }, { code: 10, amount: "36772.00" },
    ],
    surtax: { threshold1: "5818", rate1: "0.20", threshold2: "7446", rate2: "0.36" },
    taxReduction: { basicAmount: "300", perDependant: "554" },
  },
};
