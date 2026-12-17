import { encryptField, recordAudit } from "@payroll/db";
import { validateBankAccount } from "@payroll/payments";
import type { ServiceContext } from "./context";
import { UserError } from "./errors";
import { normalizeSin, requireDate, requireMoney, requireText } from "./validation";

export interface EmployeeInput {
  firstName: string;
  lastName: string;
  email?: string;
  startDate: string;
  payType: "SALARY" | "HOURLY";
  /** annual salary, or hourly rate */
  payRate: string;
  defaultHours?: string;
  sin: string;
  bankInstitution: string;
  bankTransit: string;
  bankAccount: string;
  /** TD1 totals; blank = basic personal amount */
  td1FederalClaim?: string;
  td1OntarioClaim?: string;
  additionalTax?: string;
}

export async function createEmployee(ctx: ServiceContext, raw: EmployeeInput) {
  const firstName = requireText(raw.firstName, "firstName");
  const lastName = requireText(raw.lastName, "lastName");
  const email = raw.email?.trim() || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new UserError("Invalid email", "email");
  const startDate = requireDate(raw.startDate, "startDate");
  if (raw.payType !== "SALARY" && raw.payType !== "HOURLY") throw new UserError("Choose salary or hourly", "payType");
  const payRate = requireMoney(raw.payRate, "payRate");
  const defaultHours = raw.payType === "HOURLY" && raw.defaultHours ? requireMoney(raw.defaultHours, "defaultHours") : null;
  const sin = normalizeSin(raw.sin);
  const bank = {
    institution: raw.bankInstitution.trim(),
    transit: raw.bankTransit.trim(),
    account: raw.bankAccount.replace(/\s/g, ""),
    holderName: `${firstName} ${lastName}`,
  };
  const bankErrors = validateBankAccount(bank);
  if (bankErrors.length) throw new UserError(bankErrors.join("; "), "bank");
  const optional = (v: string | undefined, f: string) => (v && v.trim() ? requireMoney(v, f, { allowZero: true }) : null);

  const employee = await ctx.tdb.employee.create({
    data: {
      companyId: ctx.companyId,
      firstName, lastName, email, startDate,
      payType: raw.payType, payRate, defaultHours,
      sinEncrypted: encryptField(sin), sinLast4: sin.slice(-4),
      bankInstitution: bank.institution, bankTransit: bank.transit,
      bankAccountEncrypted: encryptField(bank.account), bankAccountLast4: bank.account.slice(-4),
      td1FederalClaim: optional(raw.td1FederalClaim, "td1FederalClaim"),
      td1OntarioClaim: optional(raw.td1OntarioClaim, "td1OntarioClaim"),
      additionalTax: optional(raw.additionalTax, "additionalTax") ?? "0",
    },
  });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "employee.created", entityType: "Employee", entityId: employee.id,
    changes: { after: { firstName, lastName, payType: raw.payType, payRate, sin: "set", bankAccount: "set" } },
  });
  return employee;
}

export async function listEmployees(ctx: ServiceContext) {
  return ctx.tdb.employee.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: {
      id: true, firstName: true, lastName: true, email: true, payType: true, payRate: true, defaultHours: true,
      startDate: true, sinLast4: true, bankAccountLast4: true, td1FederalClaim: true, td1OntarioClaim: true,
    },
  });
}
