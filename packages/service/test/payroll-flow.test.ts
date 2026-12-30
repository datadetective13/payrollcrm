import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, decryptField, tenantDb } from "@payroll/db";
import { FakePaymentsProvider } from "@payroll/payments";
import { calculatePayPeriod } from "@payroll/payroll-engine";
import {
  approvePayRun, createDraftPayRun, createEmployee, deleteDraftPayRun, getPayRun, getPayStub, normalizeSin,
  payrollRegister, processFunding, remittanceSummary, updatePayrollSettings, UserError, type ServiceContext,
} from "../src";

const db = createPrismaClient(process.env["DATABASE_URL"]!);
const actorId = randomUUID();
const provider = () => new FakePaymentsProvider();

async function newCompany(opts: { bankAccount?: string; frequency?: "BIWEEKLY" | "MONTHLY" } = {}): Promise<ServiceContext> {
  const company = await db.company.create({ data: { legalName: `Test Co ${randomUUID().slice(0, 6)}`, province: "ON" } });
  const ctx: ServiceContext = { db, tdb: tenantDb(db, company.id), companyId: company.id, actorId, actorIp: "127.0.0.1" };
  await updatePayrollSettings(ctx, {
    payFrequency: opts.frequency ?? "BIWEEKLY", craPayrollAccount: "123456789RP0001",
    bankInstitution: "001", bankTransit: "12345", bankAccount: opts.bankAccount ?? "7654321",
    padSignerName: "Owner Person", padAccepted: true,
  });
  return ctx;
}

const employee = (over: Partial<Parameters<typeof createEmployee>[1]> = {}) => ({
  firstName: "Ana", lastName: "Silva", startDate: "2026-01-05", payType: "SALARY" as const, payRate: "78000",
  sin: "130 692 544", bankInstitution: "004", bankTransit: "54321", bankAccount: "1234567", ...over,
});

beforeAll(async () => {
  await db.user.create({ data: { id: actorId, name: "Flow Tester", email: `flow-${actorId}@example.test` } });
});
afterAll(async () => {
  await db.$disconnect();
});

describe("validation", () => {
  it("accepts a valid SIN and rejects bad ones", () => {
    expect(normalizeSin("130-692-544")).toBe("130692544");
    expect(() => normalizeSin("046 454 286")).toThrow(/not valid/); // CRA sample SIN: valid check digit, but 0 is never issued
    expect(() => normalizeSin("130 692 545")).toThrow(UserError);
    expect(() => normalizeSin("12345")).toThrow(UserError);
  });

  it("rejects incomplete payroll settings", async () => {
    const company = await db.company.create({ data: { legalName: "X", province: "ON" } });
    const ctx = { db, tdb: tenantDb(db, company.id), companyId: company.id, actorId };
    const base = { payFrequency: "BIWEEKLY" as const, craPayrollAccount: "123456789RP0001", bankInstitution: "001", bankTransit: "12345", bankAccount: "7654321", padSignerName: "O", padAccepted: true };
    await expect(updatePayrollSettings(ctx, { ...base, craPayrollAccount: "123" })).rejects.toThrow(/RP0001/);
    await expect(updatePayrollSettings(ctx, { ...base, padAccepted: false })).rejects.toThrow(/authorize/);
  });
});

describe("employees", () => {
  it("stores SIN and bank account encrypted, keeping only the last 4 in clear", async () => {
    const ctx = await newCompany();
    const e = await createEmployee(ctx, employee());
    expect(e.sinEncrypted).not.toContain("130692544");
    expect(decryptField(e.sinEncrypted!)).toBe("130692544");
    expect(e.sinLast4).toBe("2544");
    expect(decryptField(e.bankAccountEncrypted!)).toBe("1234567");
    const audit = await ctx.tdb.auditEvent.findFirst({ where: { entityId: e.id } });
    expect(JSON.stringify(audit?.changes)).not.toContain("130692544");
  });
});

describe("pay run: draft → approve → paid", () => {
  it("calculates with the engine, debits the employer, pays employees and schedules the CRA remittance", async () => {
    const ctx = await newCompany();
    const salaried = await createEmployee(ctx, employee());
    const hourly = await createEmployee(ctx, employee({ firstName: "Ben", payType: "HOURLY", payRate: "25", defaultHours: "80", bankAccount: "2345678" }));

    const draft = await createDraftPayRun(ctx, {
      payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06",
      lines: [{ employeeId: salaried.id, bonus: "500" }, { employeeId: hourly.id, hours: "72.5" }],
    });
    expect(draft.status).toBe("DRAFT");

    const run = (await getPayRun(ctx, draft.id))!;
    const ana = run.stubs.find((s) => s.employeeId === salaried.id)!;
    const ben = run.stubs.find((s) => s.employeeId === hourly.id)!;
    expect(ana.regularPay.toString()).toBe("3000"); // 78,000 / 26
    expect(ben.regularPay.toString()).toBe("1812.5"); // 25 × 72.5
    const expected = calculatePayPeriod({ payDate: "2026-06-12", frequency: "biweekly", province: "ON", regularPay: "3000", nonPeriodicPay: "500" });
    expect(ana.cpp.toString()).toBe(expected.cpp.toString());
    expect(ana.net.toFixed(2)).toBe(expected.net.toFixed2());

    // funding = net + everything owed to CRA (employee deductions + employer CPP/EI)
    const net = Number(run.totalNet), rem = Number(run.totalRemittance);
    expect(Number(run.totalFunding)).toBeCloseTo(net + rem, 2);
    expect(Number(run.totalEmployeeDeductions) + net).toBeCloseTo(Number(run.totalGross), 2);

    await approvePayRun(ctx, provider(), draft.id);
    await expect(approvePayRun(ctx, provider(), draft.id)).rejects.toThrow(/already approved/);
    await expect(deleteDraftPayRun(ctx, draft.id)).rejects.toThrow(/Only draft/);

    const result = await processFunding(ctx, provider(), draft.id);
    expect(result.status).toBe("PAID");
    const paid = (await getPayRun(ctx, draft.id))!;
    expect(paid.status).toBe("PAID");
    const debit = paid.movements.find((x) => x.kind === "EMPLOYER_DEBIT")!;
    expect(debit.status).toBe("SETTLED");
    expect(debit.amount.toString()).toBe(run.totalFunding.toString());
    const payouts = paid.movements.filter((x) => x.kind === "EMPLOYEE_PAYOUT");
    expect(payouts).toHaveLength(2);
    expect(payouts.every((p) => p.status === "SETTLED")).toBe(true);
    expect(paid.remittances[0]!.dueDate.toISOString().slice(0, 10)).toBe("2026-07-15");
    expect(paid.remittances[0]!.amount.toString()).toBe(run.totalRemittance.toString());

    const register = await payrollRegister(ctx, 2026);
    expect(register.map((r) => r.employeeName).sort()).toEqual(["Ana Silva", "Ben Silva"]);
    const rems = await remittanceSummary(ctx, 2026);
    expect(rems[0]!.periodMonth).toBe("2026-06");

    const stub = await getPayStub(ctx, ana.id);
    expect(stub!.ytd.gross!.toString()).toBe("3500");
  });

  it("carries year-to-date forward so CPP stops at the annual maximum", async () => {
    const ctx = await newCompany({ frequency: "MONTHLY" });
    const e = await createEmployee(ctx, employee({ payRate: "300000" }));
    const cpp: string[] = [];
    for (const month of ["01", "02", "03", "04"]) {
      const run = await createDraftPayRun(ctx, { payDate: `2026-${month}-28`, periodStart: `2026-${month}-01`, periodEnd: `2026-${month}-28`, lines: [{ employeeId: e.id }] });
      await approvePayRun(ctx, provider(), run.id);
      await processFunding(ctx, provider(), run.id);
      cpp.push((await getPayRun(ctx, run.id))!.stubs[0]!.cpp.toFixed(2));
    }
    // 5.95% × (25,000 − 291.66) = 1,470.15; third month is capped at 4,230.45 − 2,940.30
    expect(cpp).toEqual(["1470.15", "1470.15", "1290.15", "0.00"]);
  });

  it("a bounced employer debit (NSF) fails the run: nobody is paid and it doesn't count toward YTD", async () => {
    const ctx = await newCompany({ bankAccount: "1230000" });
    const e = await createEmployee(ctx, employee());
    const run = await createDraftPayRun(ctx, { payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06", lines: [{ employeeId: e.id }] });
    await approvePayRun(ctx, provider(), run.id);
    const result = await processFunding(ctx, provider(), run.id);
    expect(result).toMatchObject({ status: "FUNDING_FAILED", reason: "NSF" });
    const failed = (await getPayRun(ctx, run.id))!;
    expect(failed.movements.filter((x) => x.kind === "EMPLOYEE_PAYOUT")).toHaveLength(0);
    expect(failed.remittances).toHaveLength(0);

    const next = await createDraftPayRun(ctx, { payDate: "2026-06-26", periodStart: "2026-06-07", periodEnd: "2026-06-20", lines: [{ employeeId: e.id }] });
    const stub = (await getPayRun(ctx, next.id))!.stubs[0]!;
    expect((stub.factors as Record<string, string>)["C"]).toBe(stub.cpp.toFixed(2)); // first-pay CPP, no YTD from the failed run
    expect(stub.cpp.toFixed(2)).toBe(failed.stubs[0]!.cpp.toFixed(2));
  });

  it("a returned employee deposit is recorded without failing the whole run", async () => {
    const ctx = await newCompany();
    const ok = await createEmployee(ctx, employee());
    const closed = await createEmployee(ctx, employee({ firstName: "Cara", bankAccount: "5559999" }));
    const run = await createDraftPayRun(ctx, { payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06", lines: [{ employeeId: ok.id }, { employeeId: closed.id }] });
    await approvePayRun(ctx, provider(), run.id);
    await processFunding(ctx, provider(), run.id);
    const paid = (await getPayRun(ctx, run.id))!;
    expect(paid.status).toBe("PAID");
    const returned = paid.movements.filter((x) => x.status === "RETURNED");
    expect(returned).toHaveLength(1);
    expect(returned[0]!.returnReason).toBe("Account closed");
  });

  it("can't approve before payroll setup, and companies can't see each other's runs", async () => {
    const company = await db.company.create({ data: { legalName: "Not set up", province: "ON" } });
    const ctx: ServiceContext = { db, tdb: tenantDb(db, company.id), companyId: company.id, actorId };
    const e = await createEmployee(ctx, employee());
    const run = await createDraftPayRun(ctx, { payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06", lines: [{ employeeId: e.id }] });
    await expect(approvePayRun(ctx, provider(), run.id)).rejects.toThrow(/payroll setup/);

    const other = await newCompany();
    expect(await getPayRun(other, run.id)).toBeNull();
    await expect(deleteDraftPayRun(other, run.id)).rejects.toThrow();
    await deleteDraftPayRun(ctx, run.id);
    expect(await getPayRun(ctx, run.id)).toBeNull();
  });

  it("rejects bad pay run input", async () => {
    const ctx = await newCompany();
    const e = await createEmployee(ctx, employee());
    await expect(createDraftPayRun(ctx, { payDate: "2026-06-01", periodStart: "2026-05-24", periodEnd: "2026-06-06", lines: [{ employeeId: e.id }] })).rejects.toThrow(/Pay date/);
    await expect(createDraftPayRun(ctx, { payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06", lines: [] })).rejects.toThrow(/at least one/);
    await expect(createDraftPayRun(ctx, { payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06", lines: [{ employeeId: randomUUID() }] })).rejects.toThrow(/Unknown employee/);
  });
});
