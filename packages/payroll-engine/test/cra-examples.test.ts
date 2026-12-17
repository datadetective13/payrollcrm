// CRA's own worked examples from T4127 (2026 edition), checked to the cent.
import { describe, expect, it } from "vitest";
import { basicExemptionPerPeriod, calculatePayPeriod, federalBasicPersonalAmount, Money, ratesForPayDate } from "../src";

const r2026 = ratesForPayDate("2026-01-01");
const r2027 = ratesForPayDate("2027-01-01");

describe("T4127 Table 6.1: CPP basic exemption per pay period", () => {
  it.each([
    [52, "67.30"], [53, "66.03"], [26, "134.61"], [27, "129.62"], [24, "145.83"], [12, "291.66"],
  ])("%i periods → %s", (p, expected) => {
    expect(basicExemptionPerPeriod(r2026, p).toFixed2()).toBe(expected);
    expect(basicExemptionPerPeriod(r2027, p).toFixed2()).toBe(expected);
  });
});

describe("T4127 2026 'regular bonus' example (weekly $1,000 + $2,500 bonus)", () => {
  // 29 weeks passed; YTD income $30,500 incl. an earlier $1,500 bonus with F5BYTD of $14.60.
  const result = calculatePayPeriod({
    payDate: "2026-07-24", frequency: "weekly", province: "ON",
    regularPay: 1000, nonPeriodicPay: 2500,
    ytd: { pensionable: 30500, nonPeriodicPay: 1500, enhancedCppOnNonPeriodic: "14.60" },
  });
  const f = result.factors;

  it("C = $204.25", () => expect(result.cpp.toFixed2()).toBe("204.25"));
  it("F5 = $34.33, F5A = $9.81, F5B = $24.52 (to the cent)", () => {
    expect(Money.of(f["F5"]!).toCents().toFixed2()).toBe("34.33");
    expect(Money.of(f["F5A"]!).toCents().toFixed2()).toBe("9.81");
    expect(Money.of(f["F5B"]!).toCents().toFixed2()).toBe("24.52");
  });
  it("A with the bonus = $55,450.76 and without = $52,975.28", () => {
    expect(Money.of(f["withNonPeriodic.A"]!).toCents().toFixed2()).toBe("55450.76");
    expect(Money.of(f["withoutNonPeriodic.A"]!).toCents().toFixed2()).toBe("52975.28");
  });
  it("federal tax on the bonus (TB) = $323.54", () => {
    // CRA's example also credits CPP/EI from the earlier bonus in both steps; that cancels out in TB.
    // CRA's worked example rounds intermediate values; the engine follows the guide's rounding rule,
    // so allow 2 cents.
    const tb = Money.of(f["withNonPeriodic.federal.T1"]!).minus(f["withoutNonPeriodic.federal.T1"]!);
    expect(tb.minus("323.54").max(Money.of("323.54").minus(tb)).lte("0.02")).toBe(true);
  });
});

describe("Federal basic personal amount phase-out", () => {
  it("2026: full ≤ $181,440, minimum ≥ $258,482, linear in between", () => {
    expect(federalBasicPersonalAmount(r2026, Money.of(181440)).toFixed2()).toBe("16452.00");
    expect(federalBasicPersonalAmount(r2026, Money.of(258482)).toFixed2()).toBe("14829.00");
    // halfway: 16,452 − 38,521 × 1,623/77,042 = 15,640.50
    expect(federalBasicPersonalAmount(r2026, Money.of(219961)).toFixed2()).toBe("15640.50");
  });
  it("2027 amounts", () => {
    expect(federalBasicPersonalAmount(r2027, Money.of(100000)).toFixed2()).toBe("16879.00");
    expect(federalBasicPersonalAmount(r2027, Money.of(300000)).toFixed2()).toBe("15214.00");
  });
});
