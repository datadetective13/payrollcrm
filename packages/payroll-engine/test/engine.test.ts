import { describe, expect, it } from "vitest";
import { calculatePayPeriod, Money, type PayPeriodInput } from "../src";

type Freq = PayPeriodInput["frequency"];

/** Runs a whole year of identical pays, carrying YTD forward like a real payroll would. */
function runYear(year: number, frequency: Freq, periods: number, pay: number, extra: Partial<PayPeriodInput> = {}) {
  let ytd = { pensionable: Money.zero(), cpp: Money.zero(), cpp2: Money.zero(), ei: Money.zero() };
  const totals = { cpp: Money.zero(), cpp2: Money.zero(), ei: Money.zero(), tax: Money.zero(), firstCpp2Period: 0 };
  for (let n = 1; n <= periods; n++) {
    const r = calculatePayPeriod({
      payDate: `${year}-06-15`, frequency, province: "ON", regularPay: pay,
      ytd: { pensionable: ytd.pensionable.toFixed2(), cpp: ytd.cpp.toFixed2(), cpp2: ytd.cpp2.toFixed2(), ei: ytd.ei.toFixed2() },
      ...extra,
    });
    if (r.cpp2.gt(0) && !totals.firstCpp2Period) totals.firstCpp2Period = n;
    ytd = { pensionable: ytd.pensionable.plus(pay), cpp: ytd.cpp.plus(r.cpp), cpp2: ytd.cpp2.plus(r.cpp2), ei: ytd.ei.plus(r.ei) };
    totals.cpp = totals.cpp.plus(r.cpp);
    totals.cpp2 = totals.cpp2.plus(r.cpp2);
    totals.ei = totals.ei.plus(r.ei);
    totals.tax = totals.tax.plus(r.totalTax);
  }
  return totals;
}

describe("annual maximums over a full year", () => {
  it("2026 high earner ($4,000 biweekly = $104,000): hits CPP, CPP2 and EI maximums exactly", () => {
    const t = runYear(2026, "biweekly", 26, 4000);
    expect(t.cpp.toFixed2()).toBe("4230.45");
    expect(t.cpp2.toFixed2()).toBe("416.00"); // (85,000 − 74,600) × 4%
    expect(t.ei.toFixed2()).toBe("1123.07");
  });

  it("2026: CPP2 starts only once YTD pensionable earnings pass the YMPE ($74,600)", () => {
    const t = runYear(2026, "biweekly", 26, 4000);
    // 18 × 4,000 = 72,000 < 74,600 ≤ 19 × 4,000 = 76,000
    expect(t.firstCpp2Period).toBe(19);
  });

  it("2027 ($3,000 biweekly = $78,000): new CPP rate and maximums", () => {
    const t = runYear(2027, "biweekly", 26, 3000);
    expect(t.cpp.toFixed2()).toBe("4209.00");
    expect(t.cpp2.toFixed2()).toBe("52.00"); // (78,000 − 76,700) × 4%
    expect(t.ei.toFixed2()).toBe("1161.12");
  });

  it("2026 mid earner ($2,000 biweekly): never reaches a maximum, no CPP2", () => {
    const t = runYear(2026, "biweekly", 26, 2000);
    expect(t.cpp.toFixed2()).toBe(Money.of("0.0595").times(Money.of(2000).minus("134.61")).toCents().times(26).toFixed2());
    expect(t.cpp2.isZero()).toBe(true);
    expect(t.ei.toFixed2()).toBe(Money.of("32.60").times(26).toFixed2());
  });

  it("monthly and weekly frequencies reach the same CPP maximum", () => {
    expect(runYear(2026, "monthly", 12, 9000).cpp.toFixed2()).toBe("4230.45");
    expect(runYear(2026, "weekly", 52, 2000).cpp.toFixed2()).toBe("4230.45");
    expect(runYear(2026, "biweekly", 27, 4000, { periodsInYear: 27 }).cpp.toFixed2()).toBe("4230.45");
  });
});

describe("tax year is chosen by pay date", () => {
  const base = { frequency: "biweekly" as const, province: "ON" as const, regularPay: 3000 };
  it("Dec 31, 2026 uses 2026 rates; Jan 1, 2027 uses 2027 rates", () => {
    const dec = calculatePayPeriod({ ...base, payDate: "2026-12-31" });
    const jan = calculatePayPeriod({ ...base, payDate: "2027-01-01" });
    expect(dec.taxYear).toBe(2026);
    expect(jan.taxYear).toBe(2027);
    expect(dec.cpp.toFixed2()).toBe("170.49"); // 5.95% × (3,000 − 134.61)
    expect(jan.cpp.toFixed2()).toBe("164.76"); // 5.75% × (3,000 − 134.61)
  });
  it("rejects years with no rates loaded", () => {
    expect(() => calculatePayPeriod({ ...base, payDate: "2025-12-31" })).toThrow(/No payroll rates/);
  });
});

describe("inputs and edge cases", () => {
  const base = { payDate: "2026-05-01", frequency: "biweekly" as const, province: "ON" as const };

  it("net pay = gross − all deductions, and employer EI is 1.4×", () => {
    const r = calculatePayPeriod({ ...base, regularPay: 2500, deductions: { retirement: 100, unionDues: 20 } });
    expect(r.net.toFixed2()).toBe(Money.of(2500).minus(r.cpp).minus(r.cpp2).minus(r.ei).minus(r.totalTax).minus(120).toFixed2());
    expect(r.employer.ei.toFixed2()).toBe(r.ei.times("1.4").toCents().toFixed2());
    expect(r.employer.cpp.eq(r.cpp)).toBe(true);
  });

  it("RRSP and union dues lower income tax but not CPP or EI", () => {
    const plain = calculatePayPeriod({ ...base, regularPay: 2500 });
    const withDeductions = calculatePayPeriod({ ...base, regularPay: 2500, deductions: { retirement: 200, unionDues: 25 } });
    expect(withDeductions.totalTax.lt(plain.totalTax)).toBe(true);
    expect(withDeductions.cpp.eq(plain.cpp)).toBe(true);
    expect(withDeductions.ei.eq(plain.ei)).toBe(true);
  });

  it("higher TD1 claim means less tax; claim code 0 means more", () => {
    const basic = calculatePayPeriod({ ...base, regularPay: 2500 });
    const higher = calculatePayPeriod({ ...base, regularPay: 2500, td1: { federal: { kind: "amount", amount: "25000" } } });
    const none = calculatePayPeriod({ ...base, regularPay: 2500, td1: { federal: { kind: "none" }, ontario: { kind: "none" } } });
    expect(higher.federalTax.lt(basic.federalTax)).toBe(true);
    expect(none.totalTax.gt(basic.totalTax)).toBe(true);
  });

  it("additional tax (TD1 line) is added as-is", () => {
    const a = calculatePayPeriod({ ...base, regularPay: 2500 });
    const b = calculatePayPeriod({ ...base, regularPay: 2500, td1: { additionalTax: 50 } });
    expect(b.totalTax.minus(a.totalTax).toFixed2()).toBe("50.00");
  });

  it("CPP and EI exemptions", () => {
    const r = calculatePayPeriod({ ...base, regularPay: 2500, exemptions: { cpp: true, ei: true } });
    expect(r.cpp.isZero() && r.cpp2.isZero() && r.ei.isZero()).toBe(true);
  });

  it("CPP months (PM) prorate the maximum, e.g. employee turned 70 in March", () => {
    const r = calculatePayPeriod({ ...base, regularPay: 4000, cppMonths: 3, ytd: { cpp: "1050.00" } });
    // max for 3 months = 4,230.45 × 3/12 = 1,057.61; 1,057.61 − 1,050 = 7.61 left
    expect(r.cpp.toFixed2()).toBe("7.61");
  });

  it("very low pay: no tax, but CPP above the exemption", () => {
    const r = calculatePayPeriod({ ...base, regularPay: 300 });
    expect(r.totalTax.isZero()).toBe(true);
    expect(r.cpp.toFixed2()).toBe("9.84"); // 5.95% × (300 − 134.61)
  });

  it("zero pay produces all zeros", () => {
    const r = calculatePayPeriod({ ...base, regularPay: 0 });
    expect([r.cpp, r.cpp2, r.ei, r.totalTax, r.net].every((x) => x.isZero())).toBe(true);
  });

  it("a bonus-only pay gets no CPP basic exemption", () => {
    const r = calculatePayPeriod({ ...base, regularPay: 0, nonPeriodicPay: 1000 });
    expect(r.cpp.toFixed2()).toBe("59.50");
  });

  it("a bonus is taxed more than the same amount spread as regular pay would suggest (marginal rate)", () => {
    const regular = calculatePayPeriod({ ...base, regularPay: 2500 });
    const withBonus = calculatePayPeriod({ ...base, regularPay: 2500, nonPeriodicPay: 5000 });
    const bonusTax = withBonus.totalTax.minus(regular.totalTax);
    // $65k income: marginal federal 20.5% + Ontario 9.15% (plus surtax/OHP effects); sanity band
    expect(bonusTax.gt(5000 * 0.25) && bonusTax.lt(5000 * 0.4)).toBe(true);
  });

  it("flat 15% on a bonus when total annual income stays ≤ $5,000", () => {
    const r = calculatePayPeriod({ ...base, regularPay: 0, nonPeriodicPay: 1000 });
    expect(r.factors["nonPeriodicFlatRate"]).toBe("0.15");
    expect(r.totalTax.toFixed2()).toBe("150.00");
  });

  it("rejects invalid input", () => {
    expect(() => calculatePayPeriod({ ...base, regularPay: -1 })).toThrow();
    expect(() => calculatePayPeriod({ ...base, regularPay: 1, periodsInYear: 30 })).toThrow();
    expect(() => calculatePayPeriod({ ...base, province: "BC" as "ON", regularPay: 1 })).toThrow(/not supported/);
  });

  it("explains itself: every CRA factor is recorded", () => {
    const r = calculatePayPeriod({ ...base, regularPay: 2500 });
    for (const k of ["C", "EI", "F5A", "regular.A", "regular.federal.K1", "regular.federal.K2", "regular.ontario.V2", "regular.ontario.S"]) {
      expect(r.factors[k]).toBeDefined();
    }
  });
});
