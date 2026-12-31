import { recordAudit, type PayFrequency } from "@payroll/db";
import { Money, ratesForPayDate, SUPPORTED_YEARS } from "@payroll/payroll-engine";
import type { ServiceContext } from "./context";
import { isActive, startOfToday } from "./employees";
import { vacationRateFor } from "./payruns";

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

/** CRA: a T4A is needed when fees for services (box 048) are more than $500 in the year. */
export const T4A_THRESHOLD = "500";

/**
 * Year-end T4 and T4A figures from paid pay runs in the calendar year: one slip per employee
 * (boxes 14–28) and per contractor (box 048), and the T4 Summary lines, including what was
 * remitted for the year (line 82) against the deductions reported (line 80). A preparation report:
 * filing itself happens with CRA. Returns null for a year we have no CRA rates for.
 */
export async function yearEndSlips(ctx: ServiceContext, year: number) {
  if (!SUPPORTED_YEARS.includes(year)) return null;
  const rates = ratesForPayDate(`${year}-12-31`);
  const [company, stubs, rems] = await Promise.all([
    ctx.db.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { dentalBenefitsCode: true } }),
    ctx.tdb.payStub.findMany({
      where: { payRun: { status: "PAID", payDate: yearRange(year) } },
      orderBy: { employeeName: "asc" },
      include: { employee: { select: { sinLast4: true, businessNumber: true, cppExempt: true, eiExempt: true } } },
    }),
    ctx.tdb.remittance.findMany({ where: { periodMonth: { startsWith: `${year}-` } } }),
  ]);

  type T4 = {
    employeeId: string; name: string; sinLast4: string | null; cppExempt: boolean; eiExempt: boolean; pays: number;
    box14: Money; box16: Money; box16A: Money; box18: Money; box22: Money; pensionable: Money; insurable: Money;
    employerCpp: Money; employerCpp2: Money; employerEi: Money;
  };
  type T4A = { employeeId: string; name: string; businessNumber: string | null; sinLast4: string | null; payments: number; box048: Money; box022: Money };
  const t4 = new Map<string, T4>();
  const t4a = new Map<string, T4A>();
  for (const s of stubs) {
    if (s.workerType === "CONTRACTOR") {
      const r = t4a.get(s.employeeId) ?? { employeeId: s.employeeId, name: s.employeeName, businessNumber: s.employee.businessNumber, sinLast4: s.employee.sinLast4, payments: 0, box048: Money.zero(), box022: Money.zero() };
      r.name = s.employeeName;
      r.payments++;
      r.box048 = r.box048.plus(m(s.gross));
      r.box022 = r.box022.plus(m(s.federalTax)).plus(m(s.provincialTax));
      t4a.set(s.employeeId, r);
      continue;
    }
    const r = t4.get(s.employeeId) ?? {
      employeeId: s.employeeId, name: s.employeeName, sinLast4: s.employee.sinLast4, cppExempt: s.employee.cppExempt, eiExempt: s.employee.eiExempt, pays: 0,
      box14: Money.zero(), box16: Money.zero(), box16A: Money.zero(), box18: Money.zero(), box22: Money.zero(), pensionable: Money.zero(), insurable: Money.zero(),
      employerCpp: Money.zero(), employerCpp2: Money.zero(), employerEi: Money.zero(),
    };
    r.name = s.employeeName;
    r.pays++;
    r.box14 = r.box14.plus(m(s.gross));
    r.box16 = r.box16.plus(m(s.cpp));
    r.box16A = r.box16A.plus(m(s.cpp2));
    r.box18 = r.box18.plus(m(s.ei));
    r.box22 = r.box22.plus(m(s.federalTax)).plus(m(s.provincialTax));
    r.pensionable = r.pensionable.plus(m(s.pensionable));
    r.insurable = r.insurable.plus(m(s.insurable));
    r.employerCpp = r.employerCpp.plus(m(s.employerCpp));
    r.employerCpp2 = r.employerCpp2.plus(m(s.employerCpp2));
    r.employerEi = r.employerEi.plus(m(s.employerEi));
    t4.set(s.employeeId, r);
  }

  const slips = [...t4.values()].map((r) => ({
    ...r,
    // Box 24 stops at the year's maximum insurable earnings, box 26 at the second earnings ceiling
    // (YAMPE). Both are left blank for someone exempt from EI or CPP, with box 28 marked.
    box24: r.eiExempt ? null : r.insurable.min(rates.ei.maxInsurableEarnings),
    box26: r.cppExempt ? null : r.pensionable.min(rates.cpp.yampe),
  }));
  const total = (k: "box14" | "box16" | "box16A" | "box18" | "box22" | "employerCpp" | "employerCpp2" | "employerEi") =>
    slips.reduce((a, r) => a.plus(r[k]), Money.zero());
  const line80 = Money.sum([total("box16"), total("box16A"), total("employerCpp"), total("employerCpp2"), total("box18"), total("employerEi"), total("box22")].map((x) => x.toFixed2()));
  const remitted = rems.filter((r) => r.status === "PAID").reduce((a, r) => a.plus(m(r.amount)), Money.zero());
  const scheduled = rems.filter((r) => r.status !== "PAID").reduce((a, r) => a.plus(m(r.amount)), Money.zero());
  const contractors = [...t4a.values()].map((r) => ({ ...r, slipRequired: r.box048.gt(T4A_THRESHOLD) || !r.box022.isZero() }));
  const required = contractors.filter((c) => c.slipRequired);

  return {
    year,
    /** Slips and summaries are due the last day of February. */
    deadline: new Date(Date.UTC(year + 1, 2, 0)),
    maximums: { insurable: Money.of(rates.ei.maxInsurableEarnings), pensionable: Money.of(rates.cpp.yampe) },
    /** T4 box 45 for every slip; null until it's chosen in payroll settings. */
    box45: company.dentalBenefitsCode,
    t4: slips,
    t4Summary: {
      slips: slips.length,
      box14: total("box14"), box16: total("box16"), box16A: total("box16A"), box27: total("employerCpp"), box27A: total("employerCpp2"),
      box18: total("box18"), box19: total("employerEi"), box22: total("box22"),
      /** Line 82: every remittance for the year's pay, sent or still scheduled (sent by its due date). */
      line80, line82: remitted.plus(scheduled), scheduled,
      /** positive: balance owing (line 86); negative: overpayment (line 84) */
      difference: line80.minus(remitted.plus(scheduled)),
    },
    t4a: contractors,
    t4aSummary: {
      slips: required.length,
      box048: required.reduce((a, r) => a.plus(r.box048), Money.zero()),
      box022: required.reduce((a, r) => a.plus(r.box022), Money.zero()),
    },
  };
}

/**
 * What payroll cost the employer in a year (paid runs, by pay date): gross pay plus the
 * employer's CPP (with CPP2) and EI, by month and by person. Contractors cost their fees.
 */
export async function employerCostSummary(ctx: ServiceContext, year: number) {
  const runs = await ctx.tdb.payRun.findMany({
    where: { status: "PAID", payDate: yearRange(year) },
    orderBy: [{ payDate: "asc" }, { createdAt: "asc" }],
    include: { stubs: { orderBy: { employeeName: "asc" } } },
  });
  type Amounts = { gross: Money; employerCpp: Money; employerEi: Money; cost: Money };
  const zero = (): Amounts => ({ gross: Money.zero(), employerCpp: Money.zero(), employerEi: Money.zero(), cost: Money.zero() });
  const add = (into: Amounts, s: (typeof runs)[number]["stubs"][number]) => {
    const cpp = m(s.employerCpp).plus(m(s.employerCpp2));
    into.gross = into.gross.plus(m(s.gross));
    into.employerCpp = into.employerCpp.plus(cpp);
    into.employerEi = into.employerEi.plus(m(s.employerEi));
    into.cost = into.cost.plus(m(s.gross)).plus(cpp).plus(m(s.employerEi));
  };

  const months = new Map<string, Amounts & { month: string; payRuns: number; people: Set<string> }>();
  const people = new Map<string, Amounts & { employeeId: string; name: string; workerType: "EMPLOYEE" | "CONTRACTOR"; pays: number }>();
  const totals = zero();
  for (const run of runs) {
    const month = run.payDate.toISOString().slice(0, 7);
    const mo = months.get(month) ?? { month, payRuns: 0, people: new Set<string>(), ...zero() };
    mo.payRuns++;
    for (const s of run.stubs) {
      add(mo, s);
      add(totals, s);
      mo.people.add(s.employeeId);
      const p = people.get(s.employeeId) ?? { employeeId: s.employeeId, name: s.employeeName, workerType: s.workerType, pays: 0, ...zero() };
      p.name = s.employeeName;
      p.pays++;
      add(p, s);
      people.set(s.employeeId, p);
    }
    months.set(month, mo);
  }
  return {
    months: [...months.values()].map(({ people: ids, ...r }) => ({ ...r, people: ids.size })),
    people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)),
    totals: { ...totals, payRuns: runs.length, people: people.size },
  };
}

/**
 * Vacation pay liability for a calendar year: per employee with banked vacation pay (ACCRUED), the
 * balance on January 1, what was banked and paid out during the year, and what's owed at the end.
 * Counts approved and paid runs by pay date (the same runs the vacation bank uses); drafts don't count.
 * `leftOwed` flags people who are no longer employed but still have vacation pay owing.
 */
export async function vacationLiability(ctx: ServiceContext, year: number, today = startOfToday()) {
  const end = yearRange(year).lt;
  const stubs = await ctx.tdb.payStub.findMany({
    where: {
      workerType: "EMPLOYEE",
      payRun: { status: { in: ["APPROVED", "PAID"] }, payDate: { lt: end } },
      OR: [{ vacationAccrued: { not: 0 } }, { vacationTaken: { not: 0 } }],
    },
    select: { employeeId: true, vacationAccrued: true, vacationTaken: true, payRun: { select: { payDate: true } } },
  });
  const start = yearRange(year).gte;
  const sums = new Map<string, { opening: Money; accrued: Money; taken: Money; pays: number }>();
  for (const s of stubs) {
    const r = sums.get(s.employeeId) ?? { opening: Money.zero(), accrued: Money.zero(), taken: Money.zero(), pays: 0 };
    if (s.payRun.payDate < start) r.opening = r.opening.plus(m(s.vacationAccrued)).minus(m(s.vacationTaken));
    else {
      r.accrued = r.accrued.plus(m(s.vacationAccrued));
      r.taken = r.taken.plus(m(s.vacationTaken));
      r.pays++;
    }
    sums.set(s.employeeId, r);
  }
  const employees = sums.size
    ? await ctx.tdb.employee.findMany({
        where: { id: { in: [...sums.keys()] } },
        select: { id: true, firstName: true, lastName: true, status: true, endDate: true, startDate: true, vacationMode: true, vacationRate: true },
      })
    : [];
  const rateOn = new Date(Math.min(today.getTime(), end.getTime() - 86_400_000));
  const rows = employees
    .map((e) => {
      const s = sums.get(e.id)!;
      const closing = s.opening.plus(s.accrued).minus(s.taken);
      const active = isActive(e, today);
      return {
        employeeId: e.id, name: `${e.lastName}, ${e.firstName}`, active, endDate: e.endDate, vacationMode: e.vacationMode,
        rate: e.vacationMode === "ACCRUED" ? vacationRateFor(e, rateOn) : null,
        opening: s.opening, accrued: s.accrued, taken: s.taken, closing, pays: s.pays,
        leftOwed: !active && closing.gt(0),
      };
    })
    .filter((r) => !(r.opening.isZero() && r.accrued.isZero() && r.taken.isZero()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const totals = rows.reduce(
    (t, r) => ({ opening: t.opening.plus(r.opening), accrued: t.accrued.plus(r.accrued), taken: t.taken.plus(r.taken), closing: t.closing.plus(r.closing) }),
    { opening: Money.zero(), accrued: Money.zero(), taken: Money.zero(), closing: Money.zero() },
  );
  return { rows, totals };
}
