import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, tenantDb } from "@payroll/db";
import { FakePaymentsProvider } from "@payroll/payments";
import {
  approvePayRun, contractorPayments, createDraftPayRun, createEmployee, deactivateEmployee, deleteEmployee, getEmployee,
  getPayRun, listEmployees, normalizePostalCode, payrollRegister, payRunCandidates, processFunding, reactivateEmployee,
  remittanceSummary, updateCompanyDetails, updateEmployee, updatePayrollSettings, type ServiceContext,
} from "../src";

const db = createPrismaClient(process.env["DATABASE_URL"]!);
const actorId = randomUUID();
const provider = () => new FakePaymentsProvider();
const d = (s: string) => new Date(`${s}T00:00:00Z`);

async function newCompany(): Promise<ServiceContext> {
  const company = await db.company.create({ data: { legalName: `Workers Co ${randomUUID().slice(0, 6)}`, province: "ON" } });
  const ctx: ServiceContext = { db, tdb: tenantDb(db, company.id), companyId: company.id, actorId, actorIp: "127.0.0.1" };
  await updatePayrollSettings(ctx, {
    payFrequency: "BIWEEKLY", craPayrollAccount: "123456789RP0001",
    bankInstitution: "001", bankTransit: "12345", bankAccount: "7654321", padSignerName: "Owner", padAccepted: true,
  });
  return ctx;
}

const employee = (over: Partial<Parameters<typeof createEmployee>[1]> = {}) => ({
  firstName: "Ana", lastName: "Silva", startDate: "2026-01-05", payType: "SALARY" as const, payRate: "78000",
  sin: "130 692 544", bankInstitution: "004", bankTransit: "54321", bankAccount: "1234567", ...over,
});
const contractor = (over: Partial<Parameters<typeof createEmployee>[1]> = {}) => ({
  workerType: "CONTRACTOR" as const, firstName: "Olivia", lastName: "Chen", startDate: "2026-01-05",
  payType: "FIXED" as const, payRate: "850", paymentMethod: "CHEQUE" as const, businessNumber: "812345678RT0001", ...over,
});
const run = { payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06" };

beforeAll(async () => {
  await db.user.create({ data: { id: actorId, name: "Workers Tester", email: `workers-${actorId}@example.test` } });
});
afterAll(async () => {
  await db.$disconnect();
});

describe("company details", () => {
  it("validates and formats the address", async () => {
    const ctx = await newCompany();
    expect(normalizePostalCode("m5v2t6")).toBe("M5V 2T6");
    expect(() => normalizePostalCode("D5V 2T6")).toThrow(/postal code/);
    await expect(updateCompanyDetails(ctx, { legalName: "X Inc.", addressLine1: "", city: "Toronto", postalCode: "M5V 2T6" })).rejects.toThrow(/Required/);
    const c = await updateCompanyDetails(ctx, { legalName: "X Inc.", addressLine1: "1 King St W", city: "Toronto", postalCode: "m5h1a1", phone: "416-555-0100" });
    expect([c.addressLine1, c.postalCode, c.tradeName]).toEqual(["1 King St W", "M5H 1A1", null]);
    const audit = await ctx.tdb.auditEvent.findFirst({ where: { action: "company.details_updated" } });
    expect(audit).not.toBeNull();
  });
});

describe("worker setup", () => {
  it("defaults to the company's frequency and direct deposit; cheque needs no bank; contractors need no SIN", async () => {
    const ctx = await newCompany();
    const e = await createEmployee(ctx, employee());
    expect([e.workerType, e.payFrequency, e.paymentMethod]).toEqual(["EMPLOYEE", "BIWEEKLY", "DIRECT_DEPOSIT"]);
    await expect(createEmployee(ctx, employee({ bankInstitution: "", bankTransit: "", bankAccount: "" }))).rejects.toThrow(/direct deposit/);
    const cheque = await createEmployee(ctx, employee({ paymentMethod: "CHEQUE", bankInstitution: "", bankTransit: "", bankAccount: "" }));
    expect(cheque.bankAccountLast4).toBeNull();
    await expect(createEmployee(ctx, employee({ sin: "" }))).rejects.toThrow(/Required/);
    const c = await createEmployee(ctx, contractor());
    expect([c.sinLast4, c.cppExempt, c.eiExempt]).toEqual([null, true, true]);
    await expect(createEmployee(ctx, contractor({ payType: "SALARY" }))).rejects.toThrow(/fixed amount/);
    await expect(createEmployee(ctx, employee({ payType: "FIXED" }))).rejects.toThrow(/salary or hourly/);
  });

  it("edits keep SIN and bank on file when left blank, and log bank changes", async () => {
    const ctx = await newCompany();
    const e = await createEmployee(ctx, employee());
    const updated = await updateEmployee(ctx, e.id, employee({ lastName: "Silva-Costa", payRate: "80000", payFrequency: "MONTHLY", sin: "", bankInstitution: "", bankTransit: "", bankAccount: "" }));
    expect([updated.lastName, updated.payRate.toString(), updated.payFrequency, updated.sinLast4, updated.bankAccountLast4]).toEqual(["Silva-Costa", "80000", "MONTHLY", "2544", "4567"]);
    await updateEmployee(ctx, e.id, employee({ sin: "", bankAccount: "7777777" }));
    const actions = (await ctx.tdb.auditEvent.findMany({ where: { entityId: e.id }, orderBy: { occurredAt: "asc" } })).map((a) => a.action);
    expect(actions).toEqual(["employee.created", "employee.updated", "employee.updated", "employee.bank_changed"]);
    const all = JSON.stringify(await ctx.tdb.auditEvent.findMany({ where: { entityId: e.id } }));
    expect(all).not.toContain("7777777");
    expect(all).not.toContain("130692544");
  });
});

describe("end dates, inactive and delete", () => {
  it("someone with an end date can get a final pay, then drops off later pay runs", async () => {
    const ctx = await newCompany();
    const e = await createEmployee(ctx, employee());
    await deactivateEmployee(ctx, e.id, "2026-05-29");
    const today = d("2026-06-10");
    expect((await listEmployees(ctx, "active", today)).map((x) => x.id)).not.toContain(e.id);
    expect((await listEmployees(ctx, "inactive", today)).map((x) => x.id)).toContain(e.id);
    // Final pay for the period they were in.
    expect((await payRunCandidates(ctx, "BIWEEKLY", d("2026-05-24"), d("2026-06-06"))).map((x) => x.id)).toContain(e.id);
    await createDraftPayRun(ctx, { ...run, lines: [{ employeeId: e.id }] });
    // A later period: not eligible.
    expect(await payRunCandidates(ctx, "BIWEEKLY", d("2026-06-07"), d("2026-06-20"))).toHaveLength(0);
    await expect(createDraftPayRun(ctx, { payDate: "2026-06-26", periodStart: "2026-06-07", periodEnd: "2026-06-20", lines: [{ employeeId: e.id }] })).rejects.toThrow(/left before/);

    await reactivateEmployee(ctx, e.id);
    expect((await listEmployees(ctx, "active", today)).map((x) => x.id)).toContain(e.id);
  });

  it("deletes only people who have never been on a pay run", async () => {
    const ctx = await newCompany();
    const mistake = await createEmployee(ctx, employee({ firstName: "Typo" }));
    expect((await getEmployee(ctx, mistake.id))!.canDelete).toBe(true);
    await deleteEmployee(ctx, mistake.id);
    expect(await getEmployee(ctx, mistake.id)).toBeNull();

    const paid = await createEmployee(ctx, employee());
    await createDraftPayRun(ctx, { ...run, lines: [{ employeeId: paid.id }] });
    expect((await getEmployee(ctx, paid.id))!.canDelete).toBe(false);
    await expect(deleteEmployee(ctx, paid.id)).rejects.toThrow(/records are kept/);
  });
});

describe("pay runs with mixed workers", () => {
  it("contractors are paid gross; cheque pay isn't debited or deposited; CRA and PD7A count employees only", async () => {
    const ctx = await newCompany();
    const ana = await createEmployee(ctx, employee());
    const ben = await createEmployee(ctx, employee({ firstName: "Ben", paymentMethod: "CHEQUE", bankInstitution: "", bankTransit: "", bankAccount: "" }));
    const olivia = await createEmployee(ctx, contractor());
    const draft = await createDraftPayRun(ctx, { ...run, lines: [{ employeeId: ana.id }, { employeeId: ben.id }, { employeeId: olivia.id, bonus: "150" }] });
    const r = (await getPayRun(ctx, draft.id))!;
    const o = r.stubs.find((s) => s.employeeId === olivia.id)!;
    const a = r.stubs.find((s) => s.employeeId === ana.id)!;
    const b = r.stubs.find((s) => s.employeeId === ben.id)!;
    expect([o.gross.toString(), o.net.toString(), o.cpp.toString(), o.federalTax.toString(), o.employerCpp.toString()]).toEqual(["1000", "1000", "0", "0", "0"]);
    expect([o.workerType, o.paymentMethod, o.bankLast4]).toEqual(["CONTRACTOR", "CHEQUE", ""]);
    // Debit = Ana's net (direct deposit) + everything owed to CRA. Ben's and Olivia's pay is handed over by cheque.
    expect(Number(r.totalFunding)).toBeCloseTo(Number(a.net) + Number(r.totalRemittance), 2);
    expect(Number(r.totalNet)).toBeCloseTo(Number(a.net) + Number(b.net) + 1000, 2);

    await approvePayRun(ctx, provider(), draft.id);
    await processFunding(ctx, provider(), draft.id);
    const paid = (await getPayRun(ctx, draft.id))!;
    const payouts = paid.movements.filter((x) => x.kind === "EMPLOYEE_PAYOUT");
    expect(payouts.map((p) => p.payStubId)).toEqual([a.id]);

    expect((await payrollRegister(ctx, 2026)).map((x) => x.employeeName).sort()).toEqual(["Ana Silva", "Ben Silva"]);
    const contractors = await contractorPayments(ctx, 2026);
    expect(contractors.map((x) => [x.name, x.total.toFixed2(), x.businessNumber])).toEqual([["Olivia Chen", "1000.00", "812345678RT0001"]]);
    const pd7a = (await remittanceSummary(ctx, 2026))[0]!;
    expect(pd7a.employeesLastPeriod).toBe(2);
    expect(pd7a.grossPayroll.toFixed2()).toBe(Money2(Number(a.gross) + Number(b.gross)));
  });

  it("a run is for one pay schedule, and an all-cheque contractor run needs no debit", async () => {
    const ctx = await newCompany();
    const weekly = await createEmployee(ctx, employee({ payFrequency: "WEEKLY" }));
    const biweekly = await createEmployee(ctx, employee({ firstName: "Ben" }));
    await expect(createDraftPayRun(ctx, { ...run, lines: [{ employeeId: weekly.id }, { employeeId: biweekly.id }] })).rejects.toThrow(/different schedule/);
    const weeklyRun = await createDraftPayRun(ctx, { payDate: "2026-06-12", periodStart: "2026-05-31", periodEnd: "2026-06-06", lines: [{ employeeId: weekly.id }] });
    expect(weeklyRun.frequency).toBe("WEEKLY");
    expect(weeklyRun.totalGross.toString()).toBe("1500"); // 78,000 / 52

    const c = await createEmployee(ctx, contractor());
    const cRun = await createDraftPayRun(ctx, { ...run, lines: [{ employeeId: c.id }] });
    expect(cRun.totalFunding.toString()).toBe("0");
    await approvePayRun(ctx, provider(), cRun.id);
    expect((await processFunding(ctx, provider(), cRun.id)).status).toBe("PAID");
    const done = (await getPayRun(ctx, cRun.id))!;
    expect([done.movements.length, done.remittances.length]).toEqual([0, 0]);
  });
});

const Money2 = (n: number) => n.toFixed(2);
