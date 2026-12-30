import { encryptField, recordAudit, tenantDb, type PrismaClient } from "@payroll/db";
import { FakePaymentsProvider } from "@payroll/payments";
import type { ServiceContext } from "./context";
import { updateCompanyDetails, updatePayrollSettings } from "./company";
import { createEmployee, type EmployeeInput } from "./employees";
import { approvePayRun, createDraftPayRun, processFunding } from "./payruns";
import { suggestPeriod } from "./periods";
import { isoDate } from "./validation";

// Fictional people with valid-format SINs, for demos only.
const DEMO_EMPLOYEES: (EmployeeInput & { hours?: number })[] = [
  { firstName: "Ana", lastName: "Silva", startDate: "2025-03-03", payType: "SALARY", payRate: "78000", sin: "130692544", bankInstitution: "004", bankTransit: "10202", bankAccount: "4410023", email: "ana@example.com", occupation: "Store manager", addressLine1: "88 Pape Avenue", city: "Toronto", addressProvince: "ON", postalCode: "M4M 2V8" },
  { firstName: "Ben", lastName: "Tremblay", startDate: "2025-09-15", payType: "HOURLY", payRate: "24.50", defaultHours: "80", sin: "193456787", bankInstitution: "001", bankTransit: "23456", bankAccount: "8827361", occupation: "Baker", addressLine1: "15 Logan Avenue", addressLine2: "Apt 302", city: "Toronto", addressProvince: "ON", postalCode: "M4M 2M7" },
  { firstName: "Chloé", lastName: "Martin", startDate: "2026-01-12", payType: "SALARY", payRate: "52000", sin: "123456782", bankInstitution: "003", bankTransit: "00912", bankAccount: "5501287", td1FederalClaim: "19500", occupation: "Pastry chef", addressLine1: "420 Danforth Avenue", city: "Toronto", addressProvince: "ON", postalCode: "M4K 1P3" },
  { firstName: "Dev", lastName: "Patel", startDate: "2024-06-01", payType: "SALARY", payRate: "96000", sin: "268403714", bankInstitution: "006", bankTransit: "31415", bankAccount: "9271828", occupation: "Operations lead", addressLine1: "9 Riverdale Avenue", city: "Toronto", addressProvince: "ON", postalCode: "M4K 1C2" },
  { firstName: "Fatima", lastName: "Hassan", startDate: "2025-11-03", payType: "SALARY", payRate: "61000", sin: "214821001", bankInstitution: "002", bankTransit: "44120", bankAccount: "6620194", occupation: "Front of house supervisor", addressLine1: "1200 Gerrard Street East", city: "Toronto", addressProvince: "ON", postalCode: "M4L 1Y7" },
  { firstName: "Gabriel", lastName: "Roy", startDate: "2026-02-16", payType: "HOURLY", payRate: "19.75", defaultHours: "60", sin: "344821004", bankInstitution: "815", bankTransit: "30021", bankAccount: "1187420", occupation: "Counter associate", addressLine1: "37 Withrow Avenue", city: "Toronto", addressProvince: "ON", postalCode: "M4K 1C8" },
  { firstName: "Hannah", lastName: "Lee", startDate: "2025-06-09", payType: "HOURLY", payRate: "22.00", defaultHours: "80", sin: "454821000", bankInstitution: "004", bankTransit: "11807", bankAccount: "7302215", occupation: "Baker", vacationMode: "ACCRUED", addressLine1: "64 Boultbee Avenue", city: "Toronto", addressProvince: "ON", postalCode: "M4J 1A7" },
  { firstName: "Isaac", lastName: "Mensah", startDate: "2026-10-05", payType: "SALARY", payRate: "56000", sin: "524821006", bankInstitution: "001", bankTransit: "07788", bankAccount: "3390551", occupation: "Delivery driver", addressLine1: "5 Jones Avenue", city: "Toronto", addressProvince: "ON", postalCode: "M4M 2Z9" },
  // A bookkeeping contractor, paid a fixed amount by cheque: no deductions.
  { workerType: "CONTRACTOR", firstName: "Olivia", lastName: "Chen", startDate: "2025-01-06", payType: "FIXED", payRate: "850", paymentMethod: "CHEQUE", businessNumber: "812345678RT0001", email: "olivia@example.com", occupation: "Bookkeeper", addressLine1: "250 The Esplanade", addressLine2: "Suite 410", city: "Toronto", addressProvince: "ON", postalCode: "M5A 1J2" },
];

const COMPANY_ACCOUNT = "4471902";
const DAY = 86_400_000;
const utc = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Most recent Friday strictly before `today`: the last payday that has already happened. */
export function lastBiweeklyPayday(today: Date) {
  const d = new Date(utc(today).getTime() - DAY);
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

/**
 * Creates a fully set-up demo company owned by `userId`: 8 employees and ~6 months of
 * biweekly payroll, including one bounced employer debit (re-run the same day) and one
 * returned employee deposit on the latest run. The next payday is left for a live demo.
 */
export async function createDemoCompany(db: PrismaClient, userId: string, actorIp: string | null, today = new Date()) {
  const company = await db.company.create({
    data: { legalName: "Maple Street Bakery Inc.", tradeName: "Maple Street Bakery", province: "ON", locale: "en", stage: "SETUP" },
  });
  await db.membership.create({ data: { userId, companyId: company.id, role: "OWNER" } });
  const ctx: ServiceContext = { db, tdb: tenantDb(db, company.id), companyId: company.id, actorId: userId, actorIp };
  await recordAudit(ctx.tdb, {
    companyId: company.id, actorId: userId, actorIp, action: "company.created_demo", entityType: "Company", entityId: company.id,
  });

  await updateCompanyDetails(ctx, {
    legalName: "Maple Street Bakery Inc.", tradeName: "Maple Street Bakery",
    addressLine1: "212 Maple Street", addressLine2: "Unit 4", city: "Toronto", postalCode: "M4M 2T6",
    phone: "416-555-0142", contactEmail: "owner@maplestreetbakery.example",
  });
  await updatePayrollSettings(ctx, {
    payFrequency: "BIWEEKLY", craPayrollAccount: "714263852RP0001",
    bankInstitution: "004", bankTransit: "12001", bankAccount: COMPANY_ACCOUNT,
    padSignerName: "Demo Owner", padAccepted: true,
  });

  const employees = [];
  for (const e of DEMO_EMPLOYEES) employees.push({ input: e, row: await createEmployee(ctx, e) });

  const provider = new FakePaymentsProvider();
  const last = lastBiweeklyPayday(today);
  const RUNS = 13;
  const bounceIndex = 6; // a run in the middle of the history
  const setCompanyAccount = (account: string) =>
    db.company.update({ where: { id: company.id }, data: { bankAccountEncrypted: encryptField(account), bankAccountLast4: account.slice(-4) } });
  const setEmployeeAccount = (id: string, account: string) =>
    ctx.tdb.employee.update({ where: { id }, data: { bankAccountEncrypted: encryptField(account), bankAccountLast4: account.slice(-4) } });
  const ben = employees.find((e) => e.input.firstName === "Ben")!;

  for (let i = RUNS - 1; i >= 0; i--) {
    const payDate = new Date(last.getTime() - i * 14 * DAY);
    const period = suggestPeriod(payDate, "BIWEEKLY");
    const isLatest = i === 0;
    const holidayBonus = isLatest && payDate.getUTCMonth() === 11;
    const lines = employees
      .filter((e) => new Date(`${e.input.startDate}T00:00:00Z`) <= period.end)
      .map((e, k) => ({
        employeeId: e.row.id,
        hours: e.input.payType === "HOURLY" && e.input.defaultHours ? String(Number(e.input.defaultHours) + (((i * 7 + k * 3) % 9) - 4)) : undefined,
        bonus: holidayBonus ? "300" : undefined,
      }));
    const draft = { payDate: isoDate(payDate), periodStart: isoDate(period.start), periodEnd: isoDate(period.end), lines };
    const approvedAt = new Date(payDate.getTime() - 2 * DAY + 15 * 3_600_000);

    if (i === bounceIndex) {
      // The bank returned this debit (NSF); the owner topped up the account and ran it again.
      await setCompanyAccount("4470000");
      const failed = await createDraftPayRun(ctx, draft);
      await approvePayRun(ctx, provider, failed.id);
      await processFunding(ctx, provider, failed.id);
      await ctx.tdb.payRun.update({ where: { id: failed.id }, data: { approvedAt: new Date(approvedAt.getTime() - DAY) } });
      await setCompanyAccount(COMPANY_ACCOUNT);
    }
    if (isLatest) await setEmployeeAccount(ben.row.id, "8829999"); // this deposit bounces back

    const run = await createDraftPayRun(ctx, draft);
    await approvePayRun(ctx, provider, run.id);
    await processFunding(ctx, provider, run.id);
    await ctx.tdb.payRun.update({ where: { id: run.id }, data: { approvedAt } });
  }

  // Ben has since given his new account; CRA remittances whose due date has passed were paid.
  await setEmployeeAccount(ben.row.id, "8827361");
  await ctx.tdb.remittance.updateMany({ where: { dueDate: { lt: utc(today) } }, data: { status: "PAID" } });
  return company.id;
}
