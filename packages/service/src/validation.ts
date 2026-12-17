import { UserError } from "./errors";

/** Canadian SIN: 9 digits passing the Luhn check. Returns the digits only. */
export function normalizeSin(raw: string): string {
  const sin = raw.replace(/[\s-]/g, "");
  if (!/^\d{9}$/.test(sin)) throw new UserError("SIN must be 9 digits", "sin");
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(sin[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  if (sum % 10 !== 0) throw new UserError("SIN is not valid (check digit)", "sin");
  if (sin.startsWith("0") || sin.startsWith("8")) throw new UserError("SIN is not valid", "sin");
  return sin;
}

export function requireMoney(raw: unknown, field: string, { min = 0, allowZero = false } = {}): string {
  const s = String(raw ?? "").replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new UserError("Enter an amount like 1234.56", field);
  const n = Number(s);
  if ((!allowZero && n <= min) || n < min) throw new UserError("Amount is too low", field);
  if (n > 10_000_000) throw new UserError("Amount is too high", field);
  return s;
}

export function requireDate(raw: unknown, field: string): Date {
  const s = String(raw ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new UserError("Enter a date (YYYY-MM-DD)", field);
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new UserError("Invalid date", field);
  return d;
}

export function requireText(raw: unknown, field: string, max = 100): string {
  const s = String(raw ?? "").trim();
  if (!s) throw new UserError("Required", field);
  if (s.length > max) throw new UserError(`At most ${max} characters`, field);
  return s;
}

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
