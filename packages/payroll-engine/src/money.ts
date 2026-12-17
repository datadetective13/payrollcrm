import Decimal from "decimal.js";

// All payroll math goes through Money. Never use JS numbers for amounts.
// Internally keeps full precision; rounds to the cent only when asked
// (CRA formulas round intermediate results at specific steps, not every step).

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
type MoneyInput = Money | string | number;

export class Money {
  private constructor(private readonly value: Decimal) {}

  static of(input: MoneyInput): Money {
    if (input instanceof Money) return input;
    if (typeof input === "number" && !Number.isFinite(input)) throw new Error(`Invalid amount: ${input}`);
    return new Money(new D(input));
  }

  static zero(): Money {
    return new Money(new D(0));
  }

  static sum(items: readonly MoneyInput[]): Money {
    return items.reduce<Money>((acc, x) => acc.plus(x), Money.zero());
  }

  plus(x: MoneyInput): Money { return new Money(this.value.plus(Money.of(x).value)); }
  minus(x: MoneyInput): Money { return new Money(this.value.minus(Money.of(x).value)); }
  times(x: MoneyInput): Money { return new Money(this.value.times(Money.of(x).value)); }
  dividedBy(x: MoneyInput): Money {
    const d = Money.of(x).value;
    if (d.isZero()) throw new Error("Division by zero");
    return new Money(this.value.dividedBy(d));
  }

  /** Round half up to the cent (CRA convention). */
  toCents(): Money { return new Money(this.value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)); }
  /** Round half up to the nearest multiple of `step` (e.g. "0.05", as CRA's printed tables do). */
  toNearest(step: MoneyInput): Money {
    const st = Money.of(step).value;
    return new Money(this.value.dividedBy(st).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).times(st));
  }
  /** Truncate to the cent, for formulas that require dropping fractions. */
  truncateCents(): Money { return new Money(this.value.toDecimalPlaces(2, Decimal.ROUND_DOWN)); }

  max(x: MoneyInput): Money { const o = Money.of(x); return this.gte(o) ? this : o; }
  min(x: MoneyInput): Money { const o = Money.of(x); return this.lte(o) ? this : o; }
  /** Clamp below at zero: deductions and taxes never go negative. */
  floorZero(): Money { return this.max(0); }

  eq(x: MoneyInput): boolean { return this.value.eq(Money.of(x).value); }
  gt(x: MoneyInput): boolean { return this.value.gt(Money.of(x).value); }
  gte(x: MoneyInput): boolean { return this.value.gte(Money.of(x).value); }
  lt(x: MoneyInput): boolean { return this.value.lt(Money.of(x).value); }
  lte(x: MoneyInput): boolean { return this.value.lte(Money.of(x).value); }
  isZero(): boolean { return this.value.isZero(); }
  isNegative(): boolean { return this.value.isNegative() && !this.value.isZero(); }

  /** Fixed 2-decimal string, e.g. for DB Decimal(14,2) columns and XML filings. */
  toFixed2(): string { return this.value.toFixed(2, Decimal.ROUND_HALF_UP); }
  toString(): string { return this.value.toString(); }
  toJSON(): string { return this.toFixed2(); }
}
