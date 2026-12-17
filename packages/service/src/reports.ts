import { Money } from "@payroll/payroll-engine";
import type { ServiceContext } from "./context";

const m = (x: { toString(): string } | null | undefined) => Money.of(x ? x.toString() : "0");
const yearRange = (year: number) => ({ gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) });

/** Payroll register: per-employee totals for a calendar year (paid runs only). */
export async function payrollRegister(ctx: ServiceContext, year: number) {
  const stubs = await ctx.tdb.payStub.findMany({
    where: { payRun: { status: "PAID", payDate: yearRange(year) } },
    orderBy: { employeeName: "asc" },
  });
  const rows = new Map<string, { employeeName: string; pays: number; gross: Money; cpp: Money; cpp2: Money; ei: Money; tax: Money; net: Money }>();
  for (const s of stubs) {
    const r = rows.get(s.employeeId) ?? { employeeName: s.employeeName, pays: 0, gross: Money.zero(), cpp: Money.zero(), cpp2: Money.zero(), ei: Money.zero(), tax: Money.zero(), net: Money.zero() };
    r.pays++;
    r.gross = r.gross.plus(m(s.gross));
    r.cpp = r.cpp.plus(m(s.cpp));
    r.cpp2 = r.cpp2.plus(m(s.cpp2));
    r.ei = r.ei.plus(m(s.ei));
    r.tax = r.tax.plus(m(s.federalTax)).plus(m(s.provincialTax));
    r.net = r.net.plus(m(s.net));
    rows.set(s.employeeId, r);
  }
  return [...rows.values()];
}

/** What's owed to CRA, by month (regular remitter: due the 15th of the next month). */
export async function remittanceSummary(ctx: ServiceContext, year: number) {
  const rems = await ctx.tdb.remittance.findMany({
    where: { periodMonth: { startsWith: String(year) } },
    orderBy: { periodMonth: "asc" },
  });
  const months = new Map<string, { periodMonth: string; dueDate: Date; amount: Money; payRuns: number; status: string }>();
  for (const r of rems) {
    const row = months.get(r.periodMonth) ?? { periodMonth: r.periodMonth, dueDate: r.dueDate, amount: Money.zero(), payRuns: 0, status: "PAID" };
    row.amount = row.amount.plus(m(r.amount));
    row.payRuns++;
    if (r.status !== "PAID") row.status = "SCHEDULED";
    months.set(r.periodMonth, row);
  }
  return [...months.values()];
}
