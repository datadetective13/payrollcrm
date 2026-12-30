import { Money } from "@payroll/payroll-engine";
import type { ServiceContext } from "./context";

const m = (x: { toString(): string } | null | undefined) => Money.of(x ? x.toString() : "0");
const yearRange = (year: number) => ({ gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) });

/** Payroll register: per-employee totals for a calendar year (paid runs only; contractors are listed separately). */
export async function payrollRegister(ctx: ServiceContext, year: number) {
  const stubs = await ctx.tdb.payStub.findMany({
    where: { workerType: "EMPLOYEE", payRun: { status: "PAID", payDate: yearRange(year) } },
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

/** Contractor payments for a calendar year (paid runs only): the basis for T4A slips. */
export async function contractorPayments(ctx: ServiceContext, year: number) {
  const stubs = await ctx.tdb.payStub.findMany({
    where: { workerType: "CONTRACTOR", payRun: { status: "PAID", payDate: yearRange(year) } },
    orderBy: { employeeName: "asc" },
    include: { employee: { select: { businessNumber: true, sinLast4: true } } },
  });
  const rows = new Map<string, { name: string; businessNumber: string | null; sinLast4: string | null; payments: number; total: Money }>();
  for (const s of stubs) {
    const r = rows.get(s.employeeId) ?? { name: s.employeeName, businessNumber: s.employee.businessNumber, sinLast4: s.employee.sinLast4, payments: 0, total: Money.zero() };
    r.payments++;
    r.total = r.total.plus(m(s.gross));
    rows.set(s.employeeId, r);
  }
  return [...rows.values()];
}

/**
 * What's owed to CRA, by month (regular remitter: due the 15th of the next month), with the
 * figures the PD7A remittance voucher asks for: gross payroll in the month and the number of
 * employees in the last pay period. Contractors are not part of either.
 */
export async function remittanceSummary(ctx: ServiceContext, year: number) {
  const [rems, runs] = await Promise.all([
    ctx.tdb.remittance.findMany({ where: { periodMonth: { startsWith: String(year) } }, orderBy: { periodMonth: "asc" } }),
    ctx.tdb.payRun.findMany({
      where: { status: "PAID", payDate: yearRange(year) },
      orderBy: { payDate: "asc" },
      select: { id: true, payDate: true, frequency: true, stubs: { where: { workerType: "EMPLOYEE" }, select: { employeeId: true, gross: true } } },
    }),
  ]);
  type Row = { periodMonth: string; dueDate: Date; amount: Money; payRuns: number; status: string; grossPayroll: Money; employeesLastPeriod: number };
  const months = new Map<string, Row>();
  for (const r of rems) {
    const row = months.get(r.periodMonth) ?? { periodMonth: r.periodMonth, dueDate: r.dueDate, amount: Money.zero(), payRuns: 0, status: "PAID", grossPayroll: Money.zero(), employeesLastPeriod: 0 };
    row.amount = row.amount.plus(m(r.amount));
    row.payRuns++;
    if (r.status !== "PAID") row.status = "SCHEDULED";
    months.set(r.periodMonth, row);
  }
  // Gross payroll per month, and who was on the last run of each pay schedule in that month.
  const lastRunOf = new Map<string, Map<string, (typeof runs)[number]>>();
  for (const run of runs) {
    const month = run.payDate.toISOString().slice(0, 7);
    const row = months.get(month);
    if (!row) continue;
    row.grossPayroll = row.grossPayroll.plus(Money.sum(run.stubs.map((s) => s.gross.toString())));
    const bySchedule = lastRunOf.get(month) ?? new Map();
    bySchedule.set(run.frequency, run); // runs are in date order, so the last one wins
    lastRunOf.set(month, bySchedule);
  }
  for (const [month, bySchedule] of lastRunOf) {
    const people = new Set([...bySchedule.values()].flatMap((r) => r.stubs.map((s) => s.employeeId)));
    months.get(month)!.employeesLastPeriod = people.size;
  }
  return [...months.values()];
}
