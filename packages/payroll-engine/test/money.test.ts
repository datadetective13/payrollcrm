import { describe, expect, it } from "vitest";
import { Money } from "../src/money";

describe("Money", () => {
  it("avoids floating point errors", () => {
    expect(Money.of("0.1").plus("0.2").toFixed2()).toBe("0.30");
    expect(Money.sum(Array(10).fill("0.10")).eq(1)).toBe(true);
  });

  it("rounds half up to the cent", () => {
    expect(Money.of("2.675").toCents().toFixed2()).toBe("2.68");
    expect(Money.of("2.665").toCents().toFixed2()).toBe("2.67");
    expect(Money.of("-2.675").toCents().toFixed2()).toBe("-2.68");
  });

  it("truncates when asked", () => {
    expect(Money.of("2.679").truncateCents().toFixed2()).toBe("2.67");
  });

  it("keeps precision until rounded (CPP-style rate math)", () => {
    // 2,500.00 bi-weekly at 5.95% after a per-period exemption of 3,500/26
    const exemption = Money.of(3500).dividedBy(26);
    const cpp = Money.of(2500).minus(exemption).times("0.0595").toCents();
    expect(cpp.toFixed2()).toBe("140.74");
  });

  it("clamps at zero and compares", () => {
    expect(Money.of(-5).floorZero().isZero()).toBe(true);
    expect(Money.of(10).max(12).toFixed2()).toBe("12.00");
    expect(Money.of(10).min(12).toFixed2()).toBe("10.00");
  });

  it("rejects bad input", () => {
    expect(() => Money.of(Number.NaN)).toThrow();
    expect(() => Money.of(1).dividedBy(0)).toThrow();
  });

  it("serializes as a 2-decimal string", () => {
    expect(JSON.stringify({ net: Money.of("1234.5") })).toBe('{"net":"1234.50"}');
  });
});
