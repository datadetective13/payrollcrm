import { decryptField, recordAudit, type PayFrequency, type PaymentMethod, type PayRunStatus, type WorkerType } from "@payroll/db";
import { FakePaymentsProvider, type PaymentsProvider, type Transfer } from "@payroll/payments";
import { calculatePayPeriod, Money, periodsPerYear } from "@payroll/payroll-engine";
import type { ServiceContext } from "./context";
import { UserError } from "./errors";
import { engineFrequency, remittanceDueDate } from "./periods";
import { isReadyForPayroll } from "./company";
import { eligibleForPeriod, PAY_FREQUENCIES, vacationBalances } from "./employees";
import { isoDate, requireDate, requireMoney } from "./validation";

export interface PayRunLineInput {
  employeeId: string;
  /** hourly employees: hours worked this period */
  hours?: string;
  /** one-off bonus this pay */
  bonus?: string;
  /** employees on ACCRUED vacation: banked vacation pay to pay out this pay */
  vacationPayout?: string;
}

/** Full years of service on `on`. */
export function yearsOfService(start: Date, on: Date) {
  let years = on.getUTCFullYear() - start.getUTCFullYear();
  if (on.getUTCMonth() < start.getUTCMonth() || (on.getUTCMonth() === start.getUTCMonth() && on.getUTCDate() < start.getUTCDate())) years--;
  return Math.max(0, years);
}

/** Ontario ESA minimum: 4% of wages, 6% once the employee has 5 years of service. */
export const vacationRateFor = (e: { vacationRate: { toString(): string } | null; startDate: Date }, payDate: Date) =>
  e.vacationRate ? e.vacationRate.toString() : yearsOfService(e.startDate, payDate) >= 5 ? "0.06" : "0.04";

export interface CreatePayRunInput {
  /** Everyone on the run must be on this frequency. Default: the frequency of the people chosen. */
  frequency?: PayFrequency;
  payDate: string;
  periodStart: string;
  periodEnd: string;
  lines: PayRunLineInput[];
}

type StubRow = {
  companyId: string; employeeId: string; hours: string | null; employeeName: string; bankLast4: string;
  workerType: WorkerType; paymentMethod: PaymentMethod; bankInstitution: string | null; occupation: string | null;
  vacationPay: string; vacationAccrued: string; vacationTaken: string; vacationRate: string | null;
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
  const payDate = requireDate(input.payDate, "payDate");
  const periodStart = requireDate(input.periodStart, "periodStart");
  const periodEnd = requireDate(input.periodEnd, "periodEnd");
  if (periodStart > periodEnd) throw new UserError("Period start must be before period end", "periodStart");
  if (periodEnd > payDate) throw new UserError("Pay date can't be before the end of the work period", "payDate");

  if (!input.lines.length) throw new UserError("Choose at least one employee");
  const employees = await ctx.tdb.employee.findMany({ where: { id: { in: input.lines.map((l) => l.employeeId) } } });
  const byId = new Map(employees.map((e) => [e.id, e]));
  if (input.lines.some((l) => !byId.has(l.employeeId))) throw new UserError("Unknown employee");

  const payFrequency = input.frequency ?? byId.get(input.lines[0]!.employeeId)!.payFrequency;
  if (!PAY_FREQUENCIES.includes(payFrequency)) throw new UserError("Choose a pay frequency", "frequency");
  const frequency = engineFrequency(payFrequency);
  const P = periodsPerYear(frequency);
  const stubs: StubRow[] = [];
  const banked = await vacationBalances(ctx, employees.filter((e) => e.vacationMode === "ACCRUED").map((e) => e.id));
  for (const line of input.lines) {
    const e = byId.get(line.employeeId)!;
    const name = `${e.firstName} ${e.lastName}`;
    if (e.payFrequency !== payFrequency) throw new UserError(`${name} is paid on a different schedule; run them in a separate pay run`);
    if (!eligibleForPeriod(e, periodStart)) throw new UserError(`${name} left before this pay period`);
    if (e.workerType === "EMPLOYEE" && e.province !== "ON") throw new UserError(`${name}: only Ontario is supported`);
    if (e.paymentMethod === "DIRECT_DEPOSIT" && !e.bankAccountLast4) throw new UserError(`${name}: add bank details for direct deposit, or choose cheque or cash`);

    let hours: string | null = null;
    let regularPay: Money;
    if (e.payType === "HOURLY") {
      hours = requireMoney(line.hours ?? e.defaultHours?.toString() ?? "", `hours.${e.id}`, { allowZero: true });
      regularPay = m(e.payRate).times(hours).toCents();
    } else if (e.payType === "FIXED") {
      regularPay = m(e.payRate).toCents();
    } else {
      regularPay = m(e.payRate).dividedBy(P).toCents();
    }
    const bonus = line.bonus && line.bonus.trim() ? Money.of(requireMoney(line.bonus, `bonus.${e.id}`, { allowZero: true })) : Money.zero();
    const direct = e.paymentMethod === "DIRECT_DEPOSIT";
    const snapshot = {
      companyId: ctx.companyId, employeeId: e.id, hours, employeeName: name, occupation: e.occupation,
      workerType: e.workerType, paymentMethod: e.paymentMethod,
      bankLast4: direct ? e.bankAccountLast4 ?? "" : "", bankInstitution: direct ? e.bankInstitution : null,
    };

    // Vacation pay on regular wages (bonuses are treated as discretionary and excluded).
    let vacationPay = Money.zero(), vacationAccrued = Money.zero(), vacationTaken = Money.zero();
    let vacationRate: string | null = null;
    const payout = line.vacationPayout?.trim() ? Money.of(requireMoney(line.vacationPayout, `vacationPayout.${e.id}`, { allowZero: true })) : Money.zero();
    if (e.workerType === "EMPLOYEE" && e.vacationMode !== "TIME_OFF") {
      vacationRate = vacationRateFor(e, payDate);
      const earned = regularPay.times(vacationRate).toCents();
      if (e.vacationMode === "PAID_OUT") {
        vacationPay = earned;
      } else {
        vacationAccrued = earned;
        const bank = Money.of(banked.get(e.id) ?? "0");
        if (payout.gt(bank)) throw new UserError(`${name}: only $${bank.toFixed2()} of vacation pay is banked`, `vacationPayout.${e.id}`);
        vacationTaken = payout;
        vacationPay = payout;
      }
    }
    if (payout.gt(0) && e.vacationMode !== "ACCRUED") throw new UserError(`${name}: vacation pay isn't banked for them, so there's nothing to pay out`, `vacationPayout.${e.id}`);
    const vacation = {
      vacationPay: vacationPay.toFixed2(), vacationAccrued: vacationAccrued.toFixed2(), vacationTaken: vacationTaken.toFixed2(), vacationRate,
    };

    if (e.workerType === "CONTRACTOR") {
      // Contractors invoice for their work: paid gross, nothing withheld, no employer CPP/EI.
      const gross = regularPay.plus(bonus).toFixed2();
      stubs.push({
        ...snapshot, ...vacation, regularPay: regularPay.toFixed2(), bonus: bonus.toFixed2(), gross, pensionable: "0", insurable: "0",
        cpp: "0", cpp2: "0", ei: "0", federalTax: "0", provincialTax: "0", net: gross,
        employerCpp: "0", employerCpp2: "0", employerEi: "0", factors: {}, taxYear: payDate.getUTCFullYear(),
      });
      continue;
    }

    const r = calculatePayPeriod({
      payDate: isoDate(payDate), frequency, province: "ON",
      // Vacation pay paid with the regular pay is periodic income, taxed like regular pay.
      regularPay: regularPay.plus(vacationPay).toFixed2(), nonPeriodicPay: bonus.toFixed2(),
      td1: {
        federal: e.td1FederalClaim ? { kind: "amount", amount: e.td1FederalClaim.toString() } : { kind: "basic" },
        ontario: e.td1OntarioClaim ? { kind: "amount", amount: e.td1OntarioClaim.toString() } : { kind: "basic" },
        additionalTax: e.additionalTax.toString(),
      },
      exemptions: { cpp: e.cppExempt, ei: e.eiExempt },
      ytd: await yearToDate(ctx, e.id, payDate),
    });
    stubs.push({
      ...snapshot, ...vacation,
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
  // Cheque and cash are paid by the employer directly, so only direct-deposit net pay is debited.
  const depositNet = Money.sum(stubs.filter((s) => s.paymentMethod === "DIRECT_DEPOSIT").map((s) => s.net));

  const run = await ctx.tdb.payRun.create({
    data: {
      companyId: ctx.companyId, payDate, periodStart, periodEnd, frequency: payFrequency, status: "DRAFT",
      taxYear: stubs.find((s) => s.workerType === "EMPLOYEE")?.taxYear ?? payDate.getUTCFullYear(),
      totalGross: sum("gross").toFixed2(), totalNet: net.toFixed2(),
      totalEmployeeDeductions: employeeDeductions.toFixed2(),
      totalEmployerCost: sum("gross").plus(employerShare).toFixed2(),
      totalRemittance: remittance.toFixed2(),
      totalFunding: depositNet.plus(remittance).toFixed2(),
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

  // Nothing to debit when everyone is paid by cheque/cash and nothing is owed to CRA.
  let debitRef: string | null = null;
  if (m(run.totalFunding).gt(0)) {
    const transfer = await provider.debitEmployer(debitRequest(ctx, runId, run.totalFunding, funding));
    debitRef = transfer.id;
    await ctx.tdb.moneyMovement.create({
      data: {
        companyId: ctx.companyId, payRunId: runId, kind: "EMPLOYER_DEBIT", amount: run.totalFunding,
        status: "PENDING", provider: provider.name, providerRef: transfer.id, idempotencyKey: transfer.idempotencyKey,
      },
    });
  }
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "payrun.approved", entityType: "PayRun", entityId: runId,
    changes: { after: { totalFunding: run.totalFunding.toString(), debitRef } },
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
  if (!debitMovement && m(run.totalFunding).gt(0)) throw new Error("Approved run has no employer debit");

  if (debitMovement) {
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
  }

  // Funds are in: pay everyone on direct deposit. Cheque and cash are handed over by the employer.
  const employees = await ctx.tdb.employee.findMany({ where: { id: { in: run.stubs.map((s) => s.employeeId) } } });
  const byId = new Map(employees.map((e) => [e.id, e]));
  const payouts: { stubId: string; transfer: Transfer; amount: string }[] = [];
  for (const stub of run.stubs) {
    if (!m(stub.net).gt(0) || stub.paymentMethod !== "DIRECT_DEPOSIT") continue;
    const e = byId.get(stub.employeeId)!;
    if (!e.bankAccountEncrypted || !e.bankInstitution || !e.bankTransit) throw new UserError(`${stub.employeeName}: bank details are missing for direct deposit`);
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
  if (m(run.totalRemittance).gt(0)) await ctx.tdb.remittance.create({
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
    include: {
      payRun: true,
      employee: {
        select: {
          firstName: true, lastName: true, sinLast4: true, payType: true, payRate: true, businessNumber: true, vacationMode: true,
          addressLine1: true, addressLine2: true, city: true, addressProvince: true, postalCode: true,
          td1FederalClaim: true, td1OntarioClaim: true, additionalTax: true,
        },
      },
    },
  });
  if (!stub) return null;
  const ytdWhere = {
    employeeId: stub.employeeId,
    payRun: { status: { in: COUNTS_FOR_YTD }, payDate: { gte: new Date(Date.UTC(stub.payRun.payDate.getUTCFullYear(), 0, 1)), lte: stub.payRun.payDate } },
  };
  const ytd = await ctx.tdb.payStub.aggregate({
    where: ytdWhere,
    _sum: {
      gross: true, cpp: true, cpp2: true, ei: true, federalTax: true, provincialTax: true, net: true,
      regularPay: true, bonus: true, vacationPay: true, hours: true,
    },
  });
  // Banked vacation pay after this pay (only meaningful for ACCRUED).
  const bank = await ctx.tdb.payStub.aggregate({
    where: { employeeId: stub.employeeId, payRun: { status: { in: COUNTS_FOR_YTD }, payDate: { lte: stub.payRun.payDate } } },
    _sum: { vacationAccrued: true, vacationTaken: true },
  });
  const counted = COUNTS_FOR_YTD.includes(stub.payRun.status);
  const vacationBank = m(bank._sum.vacationAccrued).minus(m(bank._sum.vacationTaken))
    .plus(counted ? 0 : m(stub.vacationAccrued).minus(m(stub.vacationTaken))).toFixed2();
  return { stub, ytd: ytd._sum, vacationBank };
}

/** Every payslip on a pay run, each with its year-to-date totals: for the combined download. */
export async function getPayRunPayslips(ctx: ServiceContext, runId: string) {
  const run = await ctx.tdb.payRun.findUnique({ where: { id: runId }, select: { id: true, stubs: { orderBy: { employeeName: "asc" }, select: { id: true } } } });
  if (!run) return null;
  const slips = [];
  for (const s of run.stubs) {
    const slip = await getPayStub(ctx, s.id);
    if (slip) slips.push(slip);
  }
  return slips;
}
