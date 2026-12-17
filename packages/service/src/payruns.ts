import { decryptField, recordAudit, type PayRunStatus } from "@payroll/db";
import { FakePaymentsProvider, type PaymentsProvider, type Transfer } from "@payroll/payments";
import { calculatePayPeriod, Money, periodsPerYear } from "@payroll/payroll-engine";
import type { ServiceContext } from "./context";
import { UserError } from "./errors";
import { engineFrequency, remittanceDueDate } from "./periods";
import { isReadyForPayroll } from "./company";
import { isoDate, requireDate, requireMoney } from "./validation";

export interface PayRunLineInput {
  employeeId: string;
  /** hourly employees: hours worked this period */
  hours?: string;
  /** one-off bonus this pay */
  bonus?: string;
}

export interface CreatePayRunInput {
  payDate: string;
  periodStart: string;
  periodEnd: string;
  lines: PayRunLineInput[];
}

type StubRow = {
  companyId: string; employeeId: string; hours: string | null; employeeName: string; bankLast4: string;
  regularPay: string; bonus: string; gross: string; pensionable: string; insurable: string;
  cpp: string; cpp2: string; ei: string; federalTax: string; provincialTax: string; net: string;
  employerCpp: string; employerCpp2: string; employerEi: string; factors: Record<string, string>; taxYear: number;
};

/** Pay runs whose money has moved (or is moving) count toward year-to-date totals. */
const COUNTS_FOR_YTD: PayRunStatus[] = ["APPROVED", "PAID"];
const m = (x: { toString(): string } | null | undefined) => Money.of(x ? x.toString() : "0");

async function yearToDate(ctx: ServiceContext, employeeId: string, payDate: Date) {
  const yearStart = new Date(Date.UTC(payDate.getUTCFullYear(), 0, 1));
  const agg = await ctx.tdb.payStub.aggregate({
    where: { employeeId, payRun: { status: { in: COUNTS_FOR_YTD }, payDate: { gte: yearStart, lte: payDate } } },
    _sum: { pensionable: true, cpp: true, cpp2: true, ei: true, bonus: true },
  });
  return {
    pensionable: m(agg._sum.pensionable).toFixed2(), cpp: m(agg._sum.cpp).toFixed2(), cpp2: m(agg._sum.cpp2).toFixed2(),
    ei: m(agg._sum.ei).toFixed2(), nonPeriodicPay: m(agg._sum.bonus).toFixed2(),
  };
}

/** Calculates every employee's pay and saves the run as a DRAFT. Nothing moves yet. */
export async function createDraftPayRun(ctx: ServiceContext, input: CreatePayRunInput) {
  const company = await ctx.db.company.findUniqueOrThrow({ where: { id: ctx.companyId } });
  const payDate = requireDate(input.payDate, "payDate");
  const periodStart = requireDate(input.periodStart, "periodStart");
  const periodEnd = requireDate(input.periodEnd, "periodEnd");
  if (periodStart > periodEnd) throw new UserError("Period start must be before period end", "periodStart");
  if (periodEnd > payDate) throw new UserError("Pay date can't be before the end of the work period", "payDate");

  const employees = await ctx.tdb.employee.findMany({ where: { status: "ACTIVE" } });
  const byId = new Map(employees.map((e) => [e.id, e]));
  if (!input.lines.length) throw new UserError("Choose at least one employee");

  const frequency = engineFrequency(company.payFrequency);
  const P = periodsPerYear(frequency);
  const stubs: StubRow[] = [];
  for (const line of input.lines) {
    const e = byId.get(line.employeeId);
    if (!e) throw new UserError("Unknown employee");
    if (e.province !== "ON") throw new UserError(`${e.firstName} ${e.lastName}: only Ontario is supported`);

    let hours: string | null = null;
    let regularPay: Money;
    if (e.payType === "HOURLY") {
      hours = requireMoney(line.hours ?? e.defaultHours?.toString() ?? "", `hours.${e.id}`, { allowZero: true });
      regularPay = m(e.payRate).times(hours).toCents();
    } else {
      regularPay = m(e.payRate).dividedBy(P).toCents();
    }
    const bonus = line.bonus && line.bonus.trim() ? Money.of(requireMoney(line.bonus, `bonus.${e.id}`, { allowZero: true })) : Money.zero();

    const r = calculatePayPeriod({
      payDate: isoDate(payDate), frequency, province: "ON",
      regularPay: regularPay.toFixed2(), nonPeriodicPay: bonus.toFixed2(),
      td1: {
        federal: e.td1FederalClaim ? { kind: "amount", amount: e.td1FederalClaim.toString() } : { kind: "basic" },
        ontario: e.td1OntarioClaim ? { kind: "amount", amount: e.td1OntarioClaim.toString() } : { kind: "basic" },
        additionalTax: e.additionalTax.toString(),
      },
      exemptions: { cpp: e.cppExempt, ei: e.eiExempt },
      ytd: await yearToDate(ctx, e.id, payDate),
    });
    stubs.push({
      companyId: ctx.companyId, employeeId: e.id, hours,
      employeeName: `${e.firstName} ${e.lastName}`, bankLast4: e.bankAccountLast4,
      regularPay: regularPay.toFixed2(), bonus: bonus.toFixed2(), gross: r.gross.toFixed2(),
      pensionable: r.gross.toFixed2(), insurable: r.gross.toFixed2(),
      cpp: r.cpp.toFixed2(), cpp2: r.cpp2.toFixed2(), ei: r.ei.toFixed2(),
      federalTax: r.federalTax.toFixed2(), provincialTax: r.provincialTax.toFixed2(), net: r.net.toFixed2(),
      employerCpp: r.employer.cpp.toFixed2(), employerCpp2: r.employer.cpp2.toFixed2(), employerEi: r.employer.ei.toFixed2(),
      factors: r.factors, taxYear: r.taxYear,
    });
  }

  const sum = (k: keyof (typeof stubs)[number]) => Money.sum(stubs.map((s) => String(s[k])));
  const employeeDeductions = sum("cpp").plus(sum("cpp2")).plus(sum("ei")).plus(sum("federalTax")).plus(sum("provincialTax"));
  const employerShare = sum("employerCpp").plus(sum("employerCpp2")).plus(sum("employerEi"));
  const remittance = employeeDeductions.plus(employerShare);
  const net = sum("net");

  const run = await ctx.tdb.payRun.create({
    data: {
      companyId: ctx.companyId, payDate, periodStart, periodEnd, frequency: company.payFrequency, status: "DRAFT",
      taxYear: stubs[0]!.taxYear,
      totalGross: sum("gross").toFixed2(), totalNet: net.toFixed2(),
      totalEmployeeDeductions: employeeDeductions.toFixed2(),
      totalEmployerCost: sum("gross").plus(employerShare).toFixed2(),
      totalRemittance: remittance.toFixed2(),
      totalFunding: net.plus(remittance).toFixed2(),
      createdById: ctx.actorId,
      stubs: { create: stubs.map(({ taxYear: _t, ...s }) => s) },
    },
  });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "payrun.created", entityType: "PayRun", entityId: run.id,
    changes: { after: { payDate: isoDate(payDate), employees: stubs.length, totalGross: run.totalGross.toString() } },
  });
  return run;
}

export async function deleteDraftPayRun(ctx: ServiceContext, runId: string) {
  const res = await ctx.tdb.payRun.deleteMany({ where: { id: runId, status: "DRAFT" } });
  if (res.count !== 1) throw new UserError("Only draft pay runs can be deleted");
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "payrun.draft_deleted", entityType: "PayRun", entityId: runId,
  });
}

const toCents = (amount: { toString(): string }) => Number(Money.of(amount.toString()).times(100).toCents().toString());

async function companyFundingAccount(ctx: ServiceContext) {
  const c = await ctx.db.company.findUniqueOrThrow({ where: { id: ctx.companyId } });
  if (!isReadyForPayroll(c)) throw new UserError("Finish payroll setup (CRA account, bank account and debit authorization) first");
  return {
    company: c,
    account: { institution: c.bankInstitution!, transit: c.bankTransit!, account: decryptField(c.bankAccountEncrypted!), holderName: c.legalName },
    pad: { signedAt: c.padSignedAt!, signerName: c.padSignerName ?? "", signerIp: c.padSignerIp ?? "", agreementVersion: c.padVersion ?? "" },
  };
}

function debitRequest(ctx: ServiceContext, runId: string, amount: { toString(): string }, f: Awaited<ReturnType<typeof companyFundingAccount>>) {
  return {
    idempotencyKey: `payrun:${runId}:debit`, companyId: ctx.companyId, account: f.account, pad: f.pad,
    amountCents: toCents(amount), description: "Payroll funding",
  };
}

/** Approves a draft: locks it and asks the payments provider to debit the employer. */
export async function approvePayRun(ctx: ServiceContext, provider: PaymentsProvider, runId: string) {
  const run = await ctx.tdb.payRun.findUnique({ where: { id: runId } });
  if (!run) throw new UserError("Pay run not found");
  if (run.status !== "DRAFT") throw new UserError("This pay run was already approved");
  const funding = await companyFundingAccount(ctx);

  // Conditional update: two people clicking "approve" can't both win.
  const locked = await ctx.tdb.payRun.updateMany({
    where: { id: runId, status: "DRAFT" },
    data: { status: "APPROVED", approvedById: ctx.actorId, approvedAt: new Date() },
  });
  if (locked.count !== 1) throw new UserError("This pay run was already approved");

  const transfer = await provider.debitEmployer(debitRequest(ctx, runId, run.totalFunding, funding));
  await ctx.tdb.moneyMovement.create({
    data: {
      companyId: ctx.companyId, payRunId: runId, kind: "EMPLOYER_DEBIT", amount: run.totalFunding,
      status: "PENDING", provider: provider.name, providerRef: transfer.id, idempotencyKey: transfer.idempotencyKey,
    },
  });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "payrun.approved", entityType: "PayRun", entityId: runId,
    changes: { after: { totalFunding: run.totalFunding.toString(), debitRef: transfer.id } },
  });
}

const STATUS: Record<Transfer["status"], "PENDING" | "SETTLED" | "RETURNED" | "FAILED"> = {
  pending: "PENDING", settled: "SETTLED", returned: "RETURNED", failed: "FAILED",
};

/**
 * Moves an approved run forward once the employer's debit clears: pays each employee and
 * schedules the CRA remittance. With the fake provider this also simulates the bank clearing
 * everything at once; with a real provider it would be driven by webhooks/polling in the worker.
 */
export async function processFunding(ctx: ServiceContext, provider: PaymentsProvider, runId: string) {
  const run = await ctx.tdb.payRun.findUnique({ where: { id: runId }, include: { stubs: true, movements: true } });
  if (!run) throw new UserError("Pay run not found");
  if (run.status !== "APPROVED") throw new UserError("Only approved pay runs can be processed");
  const funding = await companyFundingAccount(ctx);
  const debitMovement = run.movements.find((x) => x.kind === "EMPLOYER_DEBIT");
  if (!debitMovement) throw new Error("Approved run has no employer debit");

  // Re-sending with the same idempotency key returns the existing transfer, never a second one.
  let debit = await provider.debitEmployer(debitRequest(ctx, runId, run.totalFunding, funding));
  if (provider instanceof FakePaymentsProvider) provider.settleAll();
  debit = await provider.getTransfer(debit.id);

  await ctx.tdb.moneyMovement.update({
    where: { id: debitMovement.id },
    data: { status: STATUS[debit.status], returnReason: debit.returnReason ?? null, providerRef: debit.id },
  });
  if (debit.status === "pending") return { status: "PENDING" as const };
  if (debit.status !== "settled") {
    await ctx.tdb.payRun.update({ where: { id: runId }, data: { status: "FUNDING_FAILED" } });
    await recordAudit(ctx.tdb, {
      companyId: ctx.companyId, actorId: "system", action: "payrun.funding_failed", entityType: "PayRun", entityId: runId,
      changes: { after: { reason: debit.returnReason ?? debit.status } },
    });
    return { status: "FUNDING_FAILED" as const, reason: debit.returnReason };
  }

  // Funds are in: pay employees.
  const employees = await ctx.tdb.employee.findMany({ where: { id: { in: run.stubs.map((s) => s.employeeId) } } });
  const byId = new Map(employees.map((e) => [e.id, e]));
  const payouts: { stubId: string; transfer: Transfer; amount: string }[] = [];
  for (const stub of run.stubs) {
    if (!m(stub.net).gt(0)) continue;
    const e = byId.get(stub.employeeId)!;
    const transfer = await provider.payEmployee({
      idempotencyKey: `payrun:${runId}:payout:${stub.id}`, companyId: ctx.companyId, employeeId: e.id,
      account: { institution: e.bankInstitution, transit: e.bankTransit, account: decryptField(e.bankAccountEncrypted), holderName: stub.employeeName },
      amountCents: toCents(stub.net), payDate: run.payDate, description: "Pay",
    });
    payouts.push({ stubId: stub.id, transfer, amount: stub.net.toString() });
  }
  if (provider instanceof FakePaymentsProvider) provider.settleAll();
  for (const p of payouts) {
    const t = await provider.getTransfer(p.transfer.id);
    await ctx.tdb.moneyMovement.create({
      data: {
        companyId: ctx.companyId, payRunId: runId, kind: "EMPLOYEE_PAYOUT", amount: p.amount, payStubId: p.stubId,
        status: STATUS[t.status], returnReason: t.returnReason ?? null, provider: provider.name, providerRef: t.id,
        idempotencyKey: t.idempotencyKey,
      },
    });
  }

  // Source deductions are held and remitted to CRA by the due date.
  await ctx.tdb.remittance.create({
    data: {
      companyId: ctx.companyId, payRunId: runId, agency: "CRA",
      periodMonth: isoDate(run.payDate).slice(0, 7), dueDate: remittanceDueDate(run.payDate), amount: run.totalRemittance,
    },
  });
  await ctx.tdb.payRun.update({ where: { id: runId }, data: { status: "PAID" } });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: "system", action: "payrun.paid", entityType: "PayRun", entityId: runId,
    changes: { after: { payouts: payouts.length, remittance: run.totalRemittance.toString() } },
  });
  return { status: "PAID" as const };
}

export async function listPayRuns(ctx: ServiceContext) {
  return ctx.tdb.payRun.findMany({ orderBy: [{ payDate: "desc" }, { createdAt: "desc" }], include: { _count: { select: { stubs: true } } } });
}

export async function getPayRun(ctx: ServiceContext, runId: string) {
  return ctx.tdb.payRun.findUnique({
    where: { id: runId },
    include: {
      stubs: { orderBy: { employeeName: "asc" } },
      movements: { orderBy: { createdAt: "asc" } },
      remittances: true,
    },
  });
}

export async function getPayStub(ctx: ServiceContext, stubId: string) {
  const stub = await ctx.tdb.payStub.findUnique({
    where: { id: stubId },
    include: { payRun: true, employee: { select: { firstName: true, lastName: true, sinLast4: true, payType: true, payRate: true } } },
  });
  if (!stub) return null;
  const ytdWhere = {
    employeeId: stub.employeeId,
    payRun: { status: { in: COUNTS_FOR_YTD }, payDate: { gte: new Date(Date.UTC(stub.payRun.payDate.getUTCFullYear(), 0, 1)), lte: stub.payRun.payDate } },
  };
  const ytd = await ctx.tdb.payStub.aggregate({
    where: ytdWhere,
    _sum: { gross: true, cpp: true, cpp2: true, ei: true, federalTax: true, provincialTax: true, net: true },
  });
  return { stub, ytd: ytd._sum };
}
