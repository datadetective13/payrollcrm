import { encryptField, recordAudit, type PayFrequency, type PaymentMethod, type PayType, type Prisma, type Province, type VacationMode, type WorkerType } from "@payroll/db";
import { normalizePostalCode } from "./company";
import { validateBankAccount } from "@payroll/payments";
import { Money } from "@payroll/payroll-engine";
import type { ServiceContext } from "./context";
import { UserError } from "./errors";
import { isoDate, normalizeSin, requireDate, requireMoney, requireText } from "./validation";

export const PAY_FREQUENCIES: PayFrequency[] = ["WEEKLY", "BIWEEKLY", "SEMIMONTHLY", "MONTHLY"];
export const PAYMENT_METHODS: PaymentMethod[] = ["DIRECT_DEPOSIT", "CHEQUE", "CASH"];
export const VACATION_MODES: VacationMode[] = ["PAID_OUT", "ACCRUED", "TIME_OFF"];
const PROVINCES: Province[] = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];
/** Pay types each kind of worker can have. */
export const PAY_TYPES: Record<WorkerType, PayType[]> = { EMPLOYEE: ["SALARY", "HOURLY"], CONTRACTOR: ["HOURLY", "FIXED"] };

export interface EmployeeInput {
  /** Default EMPLOYEE */
  workerType?: WorkerType;
  firstName: string;
  lastName: string;
  email?: string;
  startDate: string;
  /** Last day worked (optional) */
  endDate?: string;
  payType: PayType;
  /** annual salary (SALARY), hourly rate (HOURLY) or amount per pay (FIXED) */
  payRate: string;
  defaultHours?: string;
  /** Default: the company's default pay frequency */
  payFrequency?: PayFrequency;
  /** Default DIRECT_DEPOSIT */
  paymentMethod?: PaymentMethod;
  /** Required for employees. When editing, blank keeps the one on file. */
  sin?: string;
  /** Contractors: business number or GST/HST registration (optional) */
  businessNumber?: string;
  /** Required for direct deposit. When editing, all blank keeps the account on file. */
  bankInstitution?: string;
  bankTransit?: string;
  bankAccount?: string;
  /** Job title (optional) */
  occupation?: string;
  /** Home address (optional; if given: street, city, province and postal code) */
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  addressProvince?: string;
  postalCode?: string;
  /** Employees only. Default: PAID_OUT for hourly, TIME_OFF for salaried. */
  vacationMode?: VacationMode;
  /** Percent, e.g. "4". Blank = Ontario minimum (4%, 6% from 5 years of service). */
  vacationRate?: string;
  /** TD1 totals; blank = basic personal amount. Employees only. */
  td1FederalClaim?: string;
  td1OntarioClaim?: string;
  additionalTax?: string;
}

type Existing = { sinEncrypted: string | null; bankAccountEncrypted: string | null; startDate: Date } | null;

/** Validates input into the columns to save. `existing` is the current row when editing. */
async function toEmployeeData(ctx: ServiceContext, raw: EmployeeInput, existing: Existing) {
  const workerType: WorkerType = raw.workerType ?? "EMPLOYEE";
  if (workerType !== "EMPLOYEE" && workerType !== "CONTRACTOR") throw new UserError("Choose employee or contractor", "workerType");
  const contractor = workerType === "CONTRACTOR";
  const firstName = requireText(raw.firstName, "firstName");
  const lastName = requireText(raw.lastName, "lastName");
  const email = raw.email?.trim() || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new UserError("Invalid email", "email");
  const startDate = requireDate(raw.startDate, "startDate");
  const endDate = raw.endDate?.trim() ? requireDate(raw.endDate, "endDate") : null;
  if (endDate && endDate < startDate) throw new UserError("End date can't be before the start date", "endDate");

  if (!PAY_TYPES[workerType].includes(raw.payType)) {
    throw new UserError(contractor ? "Choose hourly or a fixed amount per pay" : "Choose salary or hourly", "payType");
  }
  const payRate = requireMoney(raw.payRate, "payRate");
  const defaultHours = raw.payType === "HOURLY" && raw.defaultHours?.trim() ? requireMoney(raw.defaultHours, "defaultHours") : null;

  let payFrequency = raw.payFrequency;
  if (!payFrequency) payFrequency = (await ctx.db.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { payFrequency: true } })).payFrequency;
  if (!PAY_FREQUENCIES.includes(payFrequency)) throw new UserError("Choose a pay frequency", "payFrequency");
  const paymentMethod = raw.paymentMethod ?? "DIRECT_DEPOSIT";
  if (!PAYMENT_METHODS.includes(paymentMethod)) throw new UserError("Choose a payment method", "paymentMethod");

  // SIN: employees must have one; contractors may give one (for the T4A) or a business number.
  const sinRaw = raw.sin?.trim() ?? "";
  let sin: { sinEncrypted: string; sinLast4: string } | null | undefined; // undefined = keep what's on file
  if (sinRaw) {
    const s = normalizeSin(sinRaw);
    sin = { sinEncrypted: encryptField(s), sinLast4: s.slice(-4) };
  } else if (!contractor && !existing?.sinEncrypted) {
    throw new UserError("Required", "sin");
  } else if (!existing) {
    sin = null;
  }
  const businessNumber = contractor && raw.businessNumber?.trim() ? requireText(raw.businessNumber, "businessNumber", 30) : null;

  // Bank: needed for direct deposit only. Entering any bank field means replacing the account.
  const bankEntered = [raw.bankInstitution, raw.bankTransit, raw.bankAccount].some((v) => v?.trim());
  let bank: { bankInstitution: string | null; bankTransit: string | null; bankAccountEncrypted: string | null; bankAccountLast4: string | null } | undefined;
  if (bankEntered) {
    const b = {
      institution: (raw.bankInstitution ?? "").trim(), transit: (raw.bankTransit ?? "").trim(),
      account: (raw.bankAccount ?? "").replace(/\s/g, ""), holderName: `${firstName} ${lastName}`,
    };
    const errors = validateBankAccount(b);
    if (errors.length) throw new UserError(errors.join("; "), "bank");
    bank = { bankInstitution: b.institution, bankTransit: b.transit, bankAccountEncrypted: encryptField(b.account), bankAccountLast4: b.account.slice(-4) };
  } else if (paymentMethod === "DIRECT_DEPOSIT" && !existing?.bankAccountEncrypted) {
    throw new UserError("Bank details are required for direct deposit", "bank");
  }

  const optional = (v: string | undefined, f: string) => (!contractor && v && v.trim() ? requireMoney(v, f, { allowZero: true }) : null);
  const text = (v: string | undefined, f: string, max = 200) => (v && v.trim() ? requireText(v, f, max) : null);

  // Home address: all or nothing.
  const address = { addressLine1: text(raw.addressLine1, "addressLine1"), addressLine2: text(raw.addressLine2, "addressLine2"), city: text(raw.city, "city", 100) };
  const anyAddress = address.addressLine1 || address.addressLine2 || address.city || raw.postalCode?.trim();
  let addressProvince: Province | null = null;
  let postalCode: string | null = null;
  if (anyAddress) {
    if (!address.addressLine1) throw new UserError("Required", "addressLine1");
    if (!address.city) throw new UserError("Required", "city");
    if (!PROVINCES.includes(raw.addressProvince as Province)) throw new UserError("Choose a province", "addressProvince");
    addressProvince = raw.addressProvince as Province;
    postalCode = normalizePostalCode(raw.postalCode ?? "");
  }

  // Vacation pay (employees only).
  let vacationMode: VacationMode = "TIME_OFF";
  let vacationRate: string | null = null;
  if (!contractor) {
    vacationMode = raw.vacationMode ?? (raw.payType === "HOURLY" ? "PAID_OUT" : "TIME_OFF");
    if (!VACATION_MODES.includes(vacationMode)) throw new UserError("Choose how vacation pay works", "vacationMode");
    if (raw.vacationRate?.trim() && vacationMode !== "TIME_OFF") {
      const pct = Number(raw.vacationRate.replace(/[%\s]/g, ""));
      if (!Number.isFinite(pct) || pct < 4 || pct > 20) throw new UserError("Vacation pay must be between 4% and 20% (Ontario minimum is 4%)", "vacationRate");
      vacationRate = (Math.round(pct * 100) / 10_000).toFixed(4);
    }
  }

  return {
    data: {
      workerType, firstName, lastName, email, startDate, endDate,
      occupation: text(raw.occupation, "occupation", 100), ...address, addressProvince, postalCode,
      vacationMode, vacationRate,
      payType: raw.payType, payRate, defaultHours, payFrequency, paymentMethod, businessNumber,
      ...(sin === undefined ? {} : sin === null ? { sinEncrypted: null, sinLast4: null } : sin),
      ...(bank ?? {}),
      td1FederalClaim: optional(raw.td1FederalClaim, "td1FederalClaim"),
      td1OntarioClaim: optional(raw.td1OntarioClaim, "td1OntarioClaim"),
      additionalTax: optional(raw.additionalTax, "additionalTax") ?? "0",
      // Contractors have nothing withheld.
      cppExempt: contractor, eiExempt: contractor,
    },
    sinChanged: Boolean(sin), bankChanged: Boolean(bank),
  };
}

/** What's safe to put in the audit log: everything except encrypted values. */
function auditable(data: Record<string, unknown>) {
  const { sinEncrypted: _s, bankAccountEncrypted: _b, ...rest } = data;
  return Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v instanceof Date ? isoDate(v) : v?.toString?.() ?? v]));
}

export async function createEmployee(ctx: ServiceContext, raw: EmployeeInput) {
  const { data } = await toEmployeeData(ctx, raw, null);
  const endedAlready = data.endDate && data.endDate < startOfToday();
  const employee = await ctx.tdb.employee.create({
    data: { companyId: ctx.companyId, ...data, status: endedAlready ? "INACTIVE" : "ACTIVE" } as Prisma.EmployeeUncheckedCreateInput,
  });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "employee.created", entityType: "Employee", entityId: employee.id,
    changes: { after: { ...auditable(data), sin: employee.sinEncrypted ? "set" : "none", bankAccount: employee.bankAccountEncrypted ? "set" : "none" } },
  });
  return employee;
}

export async function updateEmployee(ctx: ServiceContext, employeeId: string, raw: EmployeeInput) {
  const existing = await ctx.tdb.employee.findUnique({ where: { id: employeeId } });
  if (!existing) throw new UserError("Employee not found");
  if ((raw.workerType ?? "EMPLOYEE") !== existing.workerType) {
    const paid = await ctx.tdb.payStub.count({ where: { employeeId } });
    if (paid) throw new UserError("Someone who has been on a pay run can't switch between employee and contractor. Add them again as the other type.", "workerType");
  }
  const { data, sinChanged, bankChanged } = await toEmployeeData(ctx, raw, existing);

  const before = auditable(existing as unknown as Record<string, unknown>);
  const after = auditable(data);
  const changedKeys = Object.keys(after).filter((k) => String(before[k] ?? "") !== String(after[k] ?? "") && !k.startsWith("bank") && !k.startsWith("sin"));
  const employee = await ctx.tdb.employee.update({ where: { id: employeeId }, data });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "employee.updated", entityType: "Employee", entityId: employeeId,
    changes: {
      before: Object.fromEntries(changedKeys.map((k) => [k, before[k]])),
      after: { ...Object.fromEntries(changedKeys.map((k) => [k, after[k]])), ...(sinChanged ? { sin: "changed" } : {}) },
    },
  });
  if (bankChanged) {
    await recordAudit(ctx.tdb, {
      companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
      action: "employee.bank_changed", entityType: "Employee", entityId: employeeId,
      changes: { before: { bankAccountLast4: existing.bankAccountLast4 }, after: { bankAccountLast4: data.bankAccountLast4 } },
    });
  }
  return employee;
}

/** Marks someone as no longer working here. Their history stays; they can still get a final pay. */
export async function deactivateEmployee(ctx: ServiceContext, employeeId: string, endDateRaw: string) {
  const e = await ctx.tdb.employee.findUnique({ where: { id: employeeId } });
  if (!e) throw new UserError("Employee not found");
  const endDate = requireDate(endDateRaw, "endDate");
  if (endDate < e.startDate) throw new UserError("End date can't be before the start date", "endDate");
  await ctx.tdb.employee.update({ where: { id: employeeId }, data: { status: "INACTIVE", endDate } });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "employee.deactivated", entityType: "Employee", entityId: employeeId,
    changes: { before: { status: e.status, endDate: e.endDate ? isoDate(e.endDate) : null }, after: { status: "INACTIVE", endDate: isoDate(endDate) } },
  });
}

export async function reactivateEmployee(ctx: ServiceContext, employeeId: string) {
  const e = await ctx.tdb.employee.findUnique({ where: { id: employeeId } });
  if (!e) throw new UserError("Employee not found");
  await ctx.tdb.employee.update({ where: { id: employeeId }, data: { status: "ACTIVE", endDate: null } });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "employee.reactivated", entityType: "Employee", entityId: employeeId,
    changes: { before: { status: e.status, endDate: e.endDate ? isoDate(e.endDate) : null }, after: { status: "ACTIVE", endDate: null } },
  });
}

/**
 * Deletes someone added by mistake. Anyone who has been on a pay run (even a draft) is kept:
 * payroll records must be retained (CRA: 6 years), so set an end date instead.
 */
export async function deleteEmployee(ctx: ServiceContext, employeeId: string) {
  const e = await ctx.tdb.employee.findUnique({ where: { id: employeeId } });
  if (!e) throw new UserError("Employee not found");
  const stubs = await ctx.tdb.payStub.count({ where: { employeeId } });
  if (stubs) throw new UserError(`${e.firstName} ${e.lastName} has been on a pay run, so their records are kept. Set an end date to make them inactive instead.`);
  await ctx.tdb.employee.delete({ where: { id: employeeId } });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "employee.deleted", entityType: "Employee", entityId: employeeId,
    changes: { before: { firstName: e.firstName, lastName: e.lastName, workerType: e.workerType } },
  });
}

export function startOfToday(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** Active = not deactivated, and their end date (if any) hasn't passed. */
export function activeWhere(today = startOfToday()) {
  return { status: "ACTIVE" as const, OR: [{ endDate: null }, { endDate: { gte: today } }] };
}

export function isActive(e: { status: string; endDate: Date | null }, today = startOfToday()) {
  return e.status === "ACTIVE" && (!e.endDate || e.endDate >= today);
}

/** Can be on a pay run for a period starting `periodStart`: active, or left during/after it (final pay). */
export function eligibleForPeriod(e: { status: string; endDate: Date | null }, periodStart: Date) {
  return e.endDate ? e.endDate >= periodStart : e.status === "ACTIVE";
}

const LIST_SELECT = {
  id: true, workerType: true, firstName: true, lastName: true, email: true, payType: true, payRate: true, defaultHours: true,
  payFrequency: true, paymentMethod: true, startDate: true, endDate: true, status: true, occupation: true, vacationMode: true, vacationRate: true,
  sinLast4: true, bankAccountLast4: true, businessNumber: true, td1FederalClaim: true, td1OntarioClaim: true,
} as const;

export type EmployeeFilter = "active" | "inactive" | "all";

export async function listEmployees(ctx: ServiceContext, filter: EmployeeFilter = "active", today = startOfToday()) {
  const rows = await ctx.tdb.employee.findMany({ orderBy: [{ lastName: "asc" }, { firstName: "asc" }], select: LIST_SELECT });
  const withState = rows.map((e) => ({ ...e, active: isActive(e, today) }));
  return filter === "all" ? withState : withState.filter((e) => e.active === (filter === "active"));
}

/** Who can be paid on a pay run of this frequency for a period starting `periodStart`. */
export async function payRunCandidates(ctx: ServiceContext, frequency: PayFrequency, periodStart: Date, periodEnd: Date) {
  const rows = await ctx.tdb.employee.findMany({
    where: { payFrequency: frequency, startDate: { lte: periodEnd } },
    orderBy: [{ workerType: "asc" }, { lastName: "asc" }, { firstName: "asc" }],
    select: LIST_SELECT,
  });
  return rows.filter((e) => eligibleForPeriod(e, periodStart));
}

/** Pay frequencies of the people currently on payroll, most people first. */
export async function frequenciesInUse(ctx: ServiceContext, today = startOfToday()) {
  const groups = await ctx.tdb.employee.groupBy({ by: ["payFrequency"], where: activeWhere(today), _count: { _all: true } });
  return groups.sort((a, b) => b._count._all - a._count._all).map((g) => ({ frequency: g.payFrequency, count: g._count._all }));
}

/** One person's profile and pay history (masked: never decrypts SIN or bank). */
export async function getEmployee(ctx: ServiceContext, employeeId: string, today = startOfToday()) {
  const e = await ctx.tdb.employee.findUnique({
    where: { id: employeeId },
    select: {
      ...LIST_SELECT, bankInstitution: true, bankTransit: true, additionalTax: true, createdAt: true,
      addressLine1: true, addressLine2: true, city: true, addressProvince: true, postalCode: true,
    },
  });
  if (!e) return null;
  const vacationBank = (await vacationBalances(ctx, [employeeId])).get(employeeId) ?? "0.00";
  const stubs = await ctx.tdb.payStub.findMany({
    where: { employeeId },
    orderBy: { payRun: { payDate: "desc" } },
    select: { id: true, gross: true, net: true, payRunId: true, payRun: { select: { payDate: true, status: true } } },
  });
  return { employee: { ...e, active: isActive(e, today) }, stubs, canDelete: stubs.length === 0, vacationBank };
}

/** Banked vacation pay (accrued minus taken) on approved/paid runs, per employee, as "123.45". */
export async function vacationBalances(ctx: ServiceContext, employeeIds: string[]) {
  if (!employeeIds.length) return new Map<string, string>();
  const rows = await ctx.tdb.payStub.groupBy({
    by: ["employeeId"],
    where: { employeeId: { in: employeeIds }, payRun: { status: { in: ["APPROVED", "PAID"] } } },
    _sum: { vacationAccrued: true, vacationTaken: true },
  });
  const m = (x: { toString(): string } | null) => Money.of(x ? x.toString() : "0");
  return new Map(rows.map((r) => [r.employeeId, m(r._sum.vacationAccrued).minus(m(r._sum.vacationTaken)).toFixed2()]));
}
