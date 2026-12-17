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

export function isReadyForPayroll(c: { craPayrollAccount: string | null; bankAccountEncrypted: string | null; padSignedAt: Date | null }) {
  return Boolean(c.craPayrollAccount && c.bankAccountEncrypted && c.padSignedAt);
}
