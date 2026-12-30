import type { PayFrequency } from "@payroll/db";
import { Money } from "@payroll/payroll-engine";
import type { ServiceContext } from "./context";
import { activeWhere, frequenciesInUse } from "./employees";

const DAY = 86_400_000;
const m = (x: { toString(): string } | null | undefined) => Money.of(x ? x.toString() : "0");
const utcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** The pay date after `previous` on the company's schedule. */
export function nextPayDateAfter(previous: Date, f: PayFrequency): Date {
  const y = previous.getUTCFullYear(), mo = previous.getUTCMonth(), d = previous.getUTCDate();
  if (f === "WEEKLY") return new Date(previous.getTime() + 7 * DAY);
  if (f === "BIWEEKLY") return new Date(previous.getTime() + 14 * DAY);
  if (f === "SEMIMONTHLY") return d <= 15 ? new Date(Date.UTC(y, mo + 1, 0)) : new Date(Date.UTC(y, mo + 1, 15));
  return new Date(Date.UTC(y, mo + 2, 0));
}

/**
 * The next pay date to run on this schedule: the one after the latest paid/approved run of the
 * same frequency (skipping any already in the past), or, with no history, the first Friday at
 * least a week out (semi-monthly and monthly: their next regular pay date).
 */
export async function nextPayday(ctx: ServiceContext, frequency: PayFrequency, today = new Date()): Promise<Date> {
  const t = utcDay(today);
  const latest = await ctx.tdb.payRun.findFirst({
    where: { status: { in: ["APPROVED", "PAID"] }, frequency }, orderBy: { payDate: "desc" }, select: { payDate: true },
  });
  if (latest) {
    let next = nextPayDateAfter(latest.payDate, frequency);
    while (next < t) next = nextPayDateAfter(next, frequency);
    return next;
  }
  const d = new Date(t.getTime() + 7 * DAY);
  if (frequency === "SEMIMONTHLY" || frequency === "MONTHLY") {
    let next = nextPayDateAfter(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 0)), frequency);
    while (next < d) next = nextPayDateAfter(next, frequency);
    return next;
  }
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

/** Everything the company overview needs, in one call. `defaultFrequency` is used when nobody is on payroll yet. */
export async function getDashboard(ctx: ServiceContext, defaultFrequency: PayFrequency, today = new Date()) {
  const t = utcDay(today);
  const sixMonthsAgo = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 5, 1));
  const inUse = await frequenciesInUse(ctx, t);
  const schedules = inUse.length ? inUse : [{ frequency: defaultFrequency, count: 0 }];
  const [employees, contractors, paidRuns, openRuns, failedRuns, returned, scheduled, paydays] = await Promise.all([
    ctx.tdb.employee.count({ where: { ...activeWhere(t), workerType: "EMPLOYEE" } }),
    ctx.tdb.employee.count({ where: { ...activeWhere(t), workerType: "CONTRACTOR" } }),
    ctx.tdb.payRun.findMany({
      where: { status: "PAID", payDate: { gte: sixMonthsAgo } }, orderBy: { payDate: "asc" },
      select: { id: true, payDate: true, totalEmployerCost: true, totalNet: true, totalRemittance: true, _count: { select: { stubs: true } } },
    }),
    ctx.tdb.payRun.findMany({ where: { status: { in: ["DRAFT", "APPROVED"] } }, orderBy: { payDate: "asc" }, select: { id: true, status: true, payDate: true, totalFunding: true } }),
    ctx.tdb.payRun.findMany({
      where: { status: "FUNDING_FAILED", payDate: { gte: new Date(t.getTime() - 120 * DAY) } }, orderBy: { payDate: "desc" },
      select: { id: true, payDate: true, totalFunding: true },
    }),
    ctx.tdb.moneyMovement.findMany({
      where: { kind: "EMPLOYEE_PAYOUT", status: "RETURNED" }, orderBy: { createdAt: "desc" }, take: 5,
      select: { id: true, amount: true, returnReason: true, payRunId: true, payStubId: true, payRun: { select: { payDate: true } } },
    }),
    ctx.tdb.remittance.findMany({ where: { status: "SCHEDULED" }, orderBy: { dueDate: "asc" }, select: { dueDate: true, amount: true, periodMonth: true } }),
    Promise.all(schedules.map(async (s) => ({ ...s, date: await nextPayday(ctx, s.frequency, today) }))),
  ]);
  paydays.sort((a, b) => a.date.getTime() - b.date.getTime());

  const stubIds = returned.map((r) => r.payStubId).filter((x): x is string => !!x);
  const stubs = stubIds.length
    ? await ctx.tdb.payStub.findMany({ where: { id: { in: stubIds } }, select: { id: true, employeeName: true } })
    : [];
  const nameOf = new Map(stubs.map((s) => [s.id, s.employeeName]));

  // Cost per month for the last 6 months (months with no payroll show as zero).
  const months: { month: string; cost: Money; net: Money; remittance: Money }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1));
    months.push({ month: d.toISOString().slice(0, 7), cost: Money.zero(), net: Money.zero(), remittance: Money.zero() });
  }
  for (const r of paidRuns) {
    const row = months.find((x) => x.month === r.payDate.toISOString().slice(0, 7));
    if (!row) continue;
    row.cost = row.cost.plus(m(r.totalEmployerCost));
    row.net = row.net.plus(m(r.totalNet));
    row.remittance = row.remittance.plus(m(r.totalRemittance));
  }

  // CRA: group scheduled remittances by due date; the first one is "next due".
  const craByDue = new Map<string, { dueDate: Date; amount: Money; periodMonth: string }>();
  for (const r of scheduled) {
    const k = r.dueDate.toISOString();
    const row = craByDue.get(k) ?? { dueDate: r.dueDate, amount: Money.zero(), periodMonth: r.periodMonth };
    row.amount = row.amount.plus(m(r.amount));
    craByDue.set(k, row);
  }
  const craDue = [...craByDue.values()];

  // A failed run counts as handled once a later run with the same pay date was paid.
  const paidDates = new Set((await ctx.tdb.payRun.findMany({ where: { status: "PAID" }, select: { payDate: true } })).map((r) => r.payDate.getTime()));

  return {
    employees,
    contractors,
    nextPayday: paydays[0]!.date,
    /** Next pay date for each schedule in use, soonest first */
    paydays,
    lastRun: paidRuns.at(-1) ?? null,
    months,
    craDue,
    craOwed: craDue.reduce((a, r) => a.plus(r.amount), Money.zero()),
    openRuns,
    failedRuns: failedRuns.map((r) => ({ ...r, resolved: paidDates.has(r.payDate.getTime()) })),
    returned: returned.map((r) => ({ ...r, employeeName: r.payStubId ? nameOf.get(r.payStubId) ?? "" : "" })),
    ytdCost: paidRuns.filter((r) => r.payDate.getUTCFullYear() === t.getUTCFullYear()).reduce((a, r) => a.plus(m(r.totalEmployerCost)), Money.zero()),
  };
}
