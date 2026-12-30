import { recordAudit, type PayFrequency } from "@payroll/db";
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

/** One pay run, or every paid run with a pay date in a range (optionally one pay schedule). */
export type RegisterFilter = { runId: string } | { from: Date; to: Date; frequency?: PayFrequency };

const REGISTER_KEYS = [
  "regular", "vacation", "bonus", "gross", "cpp", "cpp2", "ei", "federalTax", "provincialTax", "deductions", "net",
  "employerCpp", "employerEi", "cost",
] as const;
export type RegisterAmounts = Record<(typeof REGISTER_KEYS)[number], Money>;
export interface RegisterRow extends RegisterAmounts {
  employeeId: string;
  employeeName: string;
  workerType: "EMPLOYEE" | "CONTRACTOR";
  pays: number;
  /** null when nobody on the row was paid by the hour */
  hours: Money | null;
}

const zeroAmounts = (): RegisterAmounts => Object.fromEntries(REGISTER_KEYS.map((k) => [k, Money.zero()])) as RegisterAmounts;

/**
 * Pay period register: what each person was paid on one pay run, or summed over a date range,
 * with the employer's share and the total cost. Contractors are listed with nothing withheld.
 * Returns null when a requested pay run isn't in this company.
 */
export async function payPeriodRegister(ctx: ServiceContext, filter: RegisterFilter) {
  const where = "runId" in filter
    ? { id: filter.runId }
    : { status: "PAID" as const, payDate: { gte: filter.from, lte: filter.to }, ...(filter.frequency ? { frequency: filter.frequency } : {}) };
  const runs = await ctx.tdb.payRun.findMany({
    where,
    orderBy: [{ payDate: "asc" }, { createdAt: "asc" }],
    include: { stubs: { orderBy: { employeeName: "asc" } } },
  });
  if ("runId" in filter && runs.length === 0) return null;

  const rows = new Map<string, RegisterRow>();
  const totals = { ...zeroAmounts(), hours: null as Money | null, pays: 0 };
  const runSummaries = runs.map((run) => {
    let gross = Money.zero(), net = Money.zero(), cost = Money.zero();
    for (const s of run.stubs) {
      const a: RegisterAmounts = {
        regular: m(s.regularPay), vacation: m(s.vacationPay), bonus: m(s.bonus), gross: m(s.gross),
        cpp: m(s.cpp), cpp2: m(s.cpp2), ei: m(s.ei), federalTax: m(s.federalTax), provincialTax: m(s.provincialTax),
        deductions: Money.sum([s.cpp, s.cpp2, s.ei, s.federalTax, s.provincialTax].map((x) => x.toString())),
        net: m(s.net), employerCpp: m(s.employerCpp).plus(m(s.employerCpp2)), employerEi: m(s.employerEi),
        cost: Money.sum([s.gross, s.employerCpp, s.employerCpp2, s.employerEi].map((x) => x.toString())),
      };
      const row = rows.get(s.employeeId) ?? { employeeId: s.employeeId, employeeName: s.employeeName, workerType: s.workerType, pays: 0, hours: null, ...zeroAmounts() };
      row.employeeName = s.employeeName; // latest name wins
      row.pays++;
      totals.pays++;
      if (s.hours !== null) {
        row.hours = (row.hours ?? Money.zero()).plus(m(s.hours));
        totals.hours = (totals.hours ?? Money.zero()).plus(m(s.hours));
      }
      for (const k of REGISTER_KEYS) {
        row[k] = row[k].plus(a[k]);
        totals[k] = totals[k].plus(a[k]);
      }
      rows.set(s.employeeId, row);
      gross = gross.plus(a.gross);
      net = net.plus(a.net);
      cost = cost.plus(a.cost);
    }
    return {
      id: run.id, payDate: run.payDate, periodStart: run.periodStart, periodEnd: run.periodEnd, frequency: run.frequency,
      status: run.status, people: run.stubs.length, gross, net, remittance: m(run.totalRemittance), cost,
    };
  });
  return {
    runs: runSummaries,
    rows: [...rows.values()].sort((a, b) => a.employeeName.localeCompare(b.employeeName)),
    totals,
  };
}

/** Pay runs to pick from in reports, newest first. */
export async function reportPayRuns(ctx: ServiceContext) {
  return ctx.tdb.payRun.findMany({
    orderBy: [{ payDate: "desc" }, { createdAt: "desc" }],
    select: { id: true, payDate: true, periodStart: true, periodEnd: true, frequency: true, status: true },
  });
}

/** Years with any pay run, plus the current year, newest first. */
export async function reportYears(ctx: ServiceContext, today = new Date()) {
  const runs = await ctx.tdb.payRun.findMany({ distinct: ["taxYear"], select: { taxYear: true } });
  return [...new Set([today.getUTCFullYear(), ...runs.map((r) => r.taxYear)])].sort((a, b) => b - a);
}

/** Audit trail for report downloads: they carry pay details for everyone on payroll. */
export async function recordReportExport(ctx: ServiceContext, report: string, format: string, filters: Record<string, string>) {
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "report.exported", entityType: "Report", entityId: report, changes: { after: { format, ...filters } },
  });
}
