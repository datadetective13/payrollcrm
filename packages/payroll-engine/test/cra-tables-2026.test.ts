// Checks the engine against CRA's published 2026 tables (T4032ON, effective 2026-01-01),
// parsed from CRA's PDFs into ./fixtures/cra-2026.
//
// CRA notes (T4127, "Tax Deductions Comparison") that the printed tables won't always equal
// the formulas: they use the middle of each pay range, claim-code midpoints, and are rounded
// to 5 cents. They also don't apply once annualized pay exceeds the YMPE. So:
//  - CPP and EI are checked at the middle of every range (range edges are themselves rounded).
//  - Tax is checked for annualized pay up to the YMPE: every value within 10 cents of the
//    table. (A formula error shows up as dollars, not cents.) Exact to-the-cent checks are
//    in cra-examples.test.ts and pdoc.test.ts.
import { describe, expect, it } from "vitest";
import { calculatePayPeriod, cppContribution, eiPremium, Money, ratesForPayDate } from "../src";
import cppTable from "./fixtures/cra-2026/cpp-biweekly.json";
import eiTable from "./fixtures/cra-2026/ei.json";
import taxBiweekly from "./fixtures/cra-2026/tax-biweekly.json";
import taxMonthly from "./fixtures/cra-2026/tax-monthly.json";

const rates = ratesForPayDate("2026-06-15");
const zero = Money.zero();
const YMPE = 74600;

describe("CPP matches CRA biweekly CPP table (2026)", () => {
  it(`all ${cppTable.rows.length} ranges`, () => {
    const mismatches: string[] = [];
    for (const r of cppTable.rows) {
      const pay = Money.of(r.from).plus(r.to).dividedBy(2).toCents();
      const c = cppContribution(rates, {
        pensionable: pay, hasPeriodicPay: true, periods: 26, months: 12,
        ytdCpp: zero, ytdCpp2: zero, ytdPensionable: zero,
      });
      if (!c.eq(r.amount)) mismatches.push(`pay ${pay}: engine ${c.toFixed2()} vs CRA ${r.amount}`);
    }
    expect(mismatches.slice(0, 10)).toEqual([]);
  });
});

describe("EI matches CRA EI premium table (2026)", () => {
  it(`all ${eiTable.rows.length} ranges`, () => {
    const mismatches: string[] = [];
    for (const r of eiTable.rows.filter((x) => x.from > 0)) {
      const pay = Money.of(r.from).plus(r.to).dividedBy(2).toCents();
      const ei = eiPremium(rates, pay, zero);
      if (!ei.eq(r.amount)) mismatches.push(`insurable ${pay}: engine ${ei.toFixed2()} vs CRA ${r.amount}`);
    }
    expect(mismatches.slice(0, 10)).toEqual([]);
  });
});

for (const table of [taxBiweekly, taxMonthly]) {
  describe(`income tax vs CRA ${table.frequency} tables (2026)`, () => {
    for (const jurisdiction of ["federal", "ON"] as const) {
      const rows = table.rows.filter((r) => r.jurisdiction === jurisdiction && r.lessThan * table.periods <= YMPE);
      it(`${jurisdiction}: ${rows.length} pay ranges × 11 claim codes`, () => {
        const outOfTolerance: string[] = [];
        let checked = 0;
        let exact = 0;
        for (const row of rows) {
          const mid = (row.from + row.lessThan) / 2;
          row.byClaimCode.forEach((expected, code) => {
            const claim = { kind: "claimCode" as const, code };
            const r = calculatePayPeriod({
              payDate: "2026-06-15", frequency: table.frequency as "biweekly" | "monthly", province: "ON",
              regularPay: mid, td1: { federal: claim, ontario: claim },
            });
            const annual = jurisdiction === "federal" ? r.factors["regular.federal.T1"] : r.factors["regular.ontario.T2"];
            const perPeriod = Money.of(annual ?? "0").dividedBy(table.periods);
            checked++;
            if (perPeriod.toNearest("0.05").eq(expected)) exact++;
            if (perPeriod.minus(expected).max(Money.of(expected).minus(perPeriod)).gt("0.10")) {
              outOfTolerance.push(`pay ${row.from}-${row.lessThan} CC${code}: engine ${perPeriod.toFixed2()} vs CRA ${expected.toFixed(2)}`);
            }
          });
        }
        expect(checked).toBeGreaterThan(1000);
        expect(outOfTolerance.slice(0, 15)).toEqual([]);
        console.info(`${table.frequency} ${jurisdiction}: ${exact}/${checked} equal to CRA at the 5-cent level`);
        expect(exact / checked).toBeGreaterThan(0.5);
      });
    }
  });
}
