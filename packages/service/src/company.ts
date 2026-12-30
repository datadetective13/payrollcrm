import { encryptField, recordAudit, type PayFrequency } from "@payroll/db";
import { validateBankAccount } from "@payroll/payments";
import type { ServiceContext } from "./context";
import { UserError } from "./errors";
import { requireText } from "./validation";

export const PAD_AGREEMENT_VERSION = "2026-12-demo";

export interface CompanyPayrollSettings {
  payFrequency: PayFrequency;
  craPayrollAccount: string;
  bankInstitution: string;
  bankTransit: string;
  bankAccount: string;
  /** Name typed by the person authorizing the pre-authorized debit */
  padSignerName: string;
  padAccepted: boolean;
}

export async function updatePayrollSettings(ctx: ServiceContext, raw: CompanyPayrollSettings) {
  const frequencies: PayFrequency[] = ["WEEKLY", "BIWEEKLY", "SEMIMONTHLY", "MONTHLY"];
  if (!frequencies.includes(raw.payFrequency)) throw new UserError("Choose a pay frequency", "payFrequency");
  const cra = raw.craPayrollAccount.replace(/\s/g, "").toUpperCase();
  if (!/^\d{9}RP\d{4}$/.test(cra)) throw new UserError("Format: 123456789RP0001", "craPayrollAccount");
  const bank = {
    institution: raw.bankInstitution.trim(), transit: raw.bankTransit.trim(),
    account: raw.bankAccount.replace(/\s/g, ""), holderName: "company",
  };
  const errors = validateBankAccount(bank);
  if (errors.length) throw new UserError(errors.join("; "), "bank");
  if (!raw.padAccepted) throw new UserError("You must authorize pre-authorized debits", "padAccepted");
  const signer = requireText(raw.padSignerName, "padSignerName");

  // Company isn't a tenant-scoped model (it IS the tenant), so scope by id explicitly.
  const company = await ctx.db.company.update({
    where: { id: ctx.companyId },
    data: {
      payFrequency: raw.payFrequency,
      craPayrollAccount: cra,
      businessNumber: cra.slice(0, 9),
      bankInstitution: bank.institution, bankTransit: bank.transit,
      bankAccountEncrypted: encryptField(bank.account), bankAccountLast4: bank.account.slice(-4),
      // Demo: the fake provider treats every well-formed account as verified.
      bankVerifiedAt: new Date(),
      padSignedAt: new Date(), padSignerName: signer, padSignerIp: ctx.actorIp ?? null, padVersion: PAD_AGREEMENT_VERSION,
      stage: "ACTIVE",
    },
  });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "company.payroll_settings_updated", entityType: "Company", entityId: ctx.companyId,
    changes: { after: { payFrequency: raw.payFrequency, craPayrollAccount: cra, bankAccount: "set", padSigner: signer } },
  });
  return company;
}

export interface CompanyDetailsInput {
  legalName: string;
  tradeName?: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  postalCode: string;
  phone?: string;
  contactEmail?: string;
}

/** "m5v2t6" → "M5V 2T6". Canadian postal codes never use D, F, I, O, Q or U. */
export function normalizePostalCode(raw: string): string {
  const s = raw.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z]\d[ABCEGHJ-NPRSTV-Z]\d$/.test(s)) throw new UserError("Enter a postal code like M5V 2T6", "postalCode");
  return `${s.slice(0, 3)} ${s.slice(3)}`;
}

/**
 * Legal name, address and contact details shown on the overview and on payslips.
 * Required: legal name, street, city, postal code. Province is set when the company is created.
 */
export async function updateCompanyDetails(ctx: ServiceContext, raw: CompanyDetailsInput) {
  const opt = (v: string | undefined, field: string, max = 100) => (v && v.trim() ? requireText(v, field, max) : null);
  const data = {
    legalName: requireText(raw.legalName, "legalName", 200),
    tradeName: opt(raw.tradeName, "tradeName", 200),
    addressLine1: requireText(raw.addressLine1, "addressLine1", 200),
    addressLine2: opt(raw.addressLine2, "addressLine2", 200),
    city: requireText(raw.city, "city"),
    postalCode: normalizePostalCode(raw.postalCode),
    phone: opt(raw.phone, "phone", 30),
    contactEmail: opt(raw.contactEmail, "contactEmail", 200),
  };
  if (data.phone && !/^[\d\s()+.-]{7,30}$/.test(data.phone)) throw new UserError("Enter a phone number like 416-555-0123", "phone");
  if (data.contactEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.contactEmail)) throw new UserError("Invalid email", "contactEmail");

  const before = await ctx.db.company.findUniqueOrThrow({ where: { id: ctx.companyId } });
  const company = await ctx.db.company.update({ where: { id: ctx.companyId }, data });
  const changed = Object.fromEntries(Object.entries(data).filter(([k, v]) => before[k as keyof typeof data] !== v));
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "company.details_updated", entityType: "Company", entityId: ctx.companyId,
    changes: { before: Object.fromEntries(Object.keys(changed).map((k) => [k, before[k as keyof typeof data]])), after: changed },
  });
  return company;
}

/** True once the address needed on payslips has been entered. */
export function hasCompanyAddress(c: { addressLine1: string | null; city: string | null; postalCode: string | null }) {
  return Boolean(c.addressLine1 && c.city && c.postalCode);
}

export function isReadyForPayroll(c: { craPayrollAccount: string | null; bankAccountEncrypted: string | null; padSignedAt: Date | null }) {
  return Boolean(c.craPayrollAccount && c.bankAccountEncrypted && c.padSignedAt);
}

/** T4 box 45 codes: what dental care the employer offered employees on December 31. */
export const DENTAL_BENEFITS_CODES = [1, 2, 3, 4, 5] as const;
export type DentalBenefitsCode = (typeof DENTAL_BENEFITS_CODES)[number];

/** Box 45 for every T4 the company issues. */
export async function updateDentalBenefitsCode(ctx: ServiceContext, raw: string | number) {
  const code = Number(raw);
  if (!DENTAL_BENEFITS_CODES.includes(code as DentalBenefitsCode)) throw new UserError("Choose what dental coverage you offer", "dentalBenefitsCode");
  const before = await ctx.db.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { dentalBenefitsCode: true } });
  const company = await ctx.db.company.update({ where: { id: ctx.companyId }, data: { dentalBenefitsCode: code } });
  await recordAudit(ctx.tdb, {
    companyId: ctx.companyId, actorId: ctx.actorId, actorIp: ctx.actorIp ?? null,
    action: "company.dental_benefits_updated", entityType: "Company", entityId: ctx.companyId,
    changes: { before: { dentalBenefitsCode: before.dentalBenefitsCode }, after: { dentalBenefitsCode: code } },
  });
  return company;
}
