import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, tenantDb } from "@payroll/db";
import { FakePaymentsProvider } from "@payroll/payments";
import { calculatePayPeriod } from "@payroll/payroll-engine";
import {
  approvePayRun, createDraftPayRun, createEmployee, getEmployee, getPayRun, getPayStub, processFunding,
  updatePayrollSettings, yearsOfService, type ServiceContext,
} from "../src";

const db = createPrismaClient(process.env["DATABASE_URL"]!);
const actorId = randomUUID();
const d = (s: string) => new Date(`${s}T00:00:00Z`);

async function newCompany(): Promise<ServiceContext> {
  const company = await db.company.create({ data: { legalName: `Vacation Co ${randomUUID().slice(0, 6)}`, province: "ON" } });
  const ctx: ServiceContext = { db, tdb: tenantDb(db, company.id), companyId: company.id, actorId, actorIp: null };
  await updatePayrollSettings(ctx, {
    payFrequency: "BIWEEKLY", craPayrollAccount: "123456789RP0001",
    bankInstitution: "001", bankTransit: "12345", bankAccount: "7654321", padSignerName: "Owner", padAccepted: true,
  });
  return ctx;
}
const hourly = (over: Partial<Parameters<typeof createEmployee>[1]> = {}) => ({
  firstName: "Ben", lastName: "Tremblay", startDate: "2025-09-15", payType: "HOURLY" as const, payRate: "25", defaultHours: "80",
  sin: "193456787", bankInstitution: "001", bankTransit: "23456", bankAccount: "8827361", ...over,
});
const periods = [
  { payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06" },
  { payDate: "2026-06-26", periodStart: "2026-06-07", periodEnd: "2026-06-20" },
];
async function pay(ctx: ServiceContext, i: number, lines: Parameters<typeof createDraftPayRun>[1]["lines"]) {
  const run = await createDraftPayRun(ctx, { ...periods[i]!, lines });
  await approvePayRun(ctx, new FakePaymentsProvider(), run.id);
  await processFunding(ctx, new FakePaymentsProvider(), run.id);
  return (await getPayRun(ctx, run.id))!;
}

beforeAll(async () => {
  await db.user.create({ data: { id: actorId, name: "Vacation Tester", email: `vacation-${actorId}@example.test` } });
});
afterAll(async () => {
  await db.$disconnect();
});

describe("vacation pay", () => {
  it("counts full years of service", () => {
    expect(yearsOfService(d("2021-06-13"), d("2026-06-12"))).toBe(4);
    expect(yearsOfService(d("2021-06-12"), d("2026-06-12"))).toBe(5);
  });

  it("hourly employees get 4% paid out with each pay, taxed as regular pay; 6% after 5 years", async () => {
    const ctx = await newCompany();
    const ben = await createEmployee(ctx, hourly());
    const senior = await createEmployee(ctx, hourly({ firstName: "Sam", startDate: "2020-01-06", bankAccount: "8827362" }));
    expect(ben.vacationMode).toBe("PAID_OUT");
    const run = (await getPayRun(ctx, (await createDraftPayRun(ctx, { ...periods[0]!, lines: [{ employeeId: ben.id, hours: "80" }, { employeeId: senior.id, hours: "80" }] })).id))!;
    const b = run.stubs.find((s) => s.employeeId === ben.id)!;
    const s = run.stubs.find((x) => x.employeeId === senior.id)!;
    expect([b.regularPay.toString(), b.vacationPay.toString(), b.gross.toString(), b.vacationRate?.toString()]).toEqual(["2000", "80", "2080", "0.04"]);
    expect([s.vacationPay.toString(), s.vacationRate?.toString()]).toEqual(["120", "0.06"]);
    const expected = calculatePayPeriod({ payDate: "2026-06-12", frequency: "biweekly", province: "ON", regularPay: "2080" });
    expect(b.net.toFixed(2)).toBe(expected.net.toFixed2());
    expect(b.cpp.toFixed(2)).toBe(expected.cpp.toFixed2());
  });

  it("salaried employees and contractors get no vacation pay line", async () => {
    const ctx = await newCompany();
    const ana = await createEmployee(ctx, hourly({ firstName: "Ana", payType: "SALARY", payRate: "78000", defaultHours: "" }));
    const olivia = await createEmployee(ctx, { workerType: "CONTRACTOR", firstName: "Olivia", lastName: "Chen", startDate: "2025-01-06", payType: "HOURLY", payRate: "40", paymentMethod: "CHEQUE", vacationMode: "PAID_OUT" });
    expect([ana.vacationMode, olivia.vacationMode]).toEqual(["TIME_OFF", "TIME_OFF"]);
    const run = (await getPayRun(ctx, (await createDraftPayRun(ctx, { ...periods[0]!, lines: [{ employeeId: ana.id }, { employeeId: olivia.id, hours: "10" }] })).id))!;
    expect(run.stubs.map((s) => s.vacationPay.toString())).toEqual(["0", "0"]);
  });

  it("accrued vacation is banked, not paid, and can be paid out later up to the balance", async () => {
    const ctx = await newCompany();
    const hannah = await createEmployee(ctx, hourly({ firstName: "Hannah", vacationMode: "ACCRUED", vacationRate: "5" }));
    expect(hannah.vacationRate?.toString()).toBe("0.05");
    await expect(createDraftPayRun(ctx, { ...periods[0]!, lines: [{ employeeId: hannah.id, vacationPayout: "10" }] })).rejects.toThrow(/banked/);

    const first = await pay(ctx, 0, [{ employeeId: hannah.id, hours: "80" }]);
    const s1 = first.stubs[0]!;
    expect([s1.vacationAccrued.toString(), s1.vacationPay.toString(), s1.gross.toString()]).toEqual(["100", "0", "2000"]);
    expect((await getEmployee(ctx, hannah.id))!.vacationBank).toBe("100.00");
    expect((await getPayStub(ctx, s1.id))!.vacationBank).toBe("100.00");

    await expect(createDraftPayRun(ctx, { ...periods[1]!, lines: [{ employeeId: hannah.id, hours: "80", vacationPayout: "150" }] })).rejects.toThrow(/only \$100\.00/);
    const second = await pay(ctx, 1, [{ employeeId: hannah.id, hours: "80", vacationPayout: "60" }]);
    const s2 = second.stubs[0]!;
    expect([s2.vacationAccrued.toString(), s2.vacationTaken.toString(), s2.vacationPay.toString(), s2.gross.toString()]).toEqual(["100", "60", "60", "2060"]);
    expect((await getEmployee(ctx, hannah.id))!.vacationBank).toBe("140.00");
    const slip = (await getPayStub(ctx, s2.id))!;
    expect([slip.vacationBank, slip.ytd.vacationPay?.toString()]).toEqual(["140.00", "60"]);
  });

  it("rejects paying out vacation for someone who doesn't bank it, and bad rates", async () => {
    const ctx = await newCompany();
    const ben = await createEmployee(ctx, hourly());
    await expect(createDraftPayRun(ctx, { ...periods[0]!, lines: [{ employeeId: ben.id, vacationPayout: "10" }] })).rejects.toThrow(/isn't banked/);
    await expect(createEmployee(ctx, hourly({ vacationRate: "3" }))).rejects.toThrow(/4%/);
  });

  it("stores the home address all-or-nothing and the job title", async () => {
    const ctx = await newCompany();
    await expect(createEmployee(ctx, hourly({ addressLine1: "15 Logan Avenue" }))).rejects.toThrow(/Required/);
    const e = await createEmployee(ctx, hourly({ occupation: "Baker", addressLine1: "15 Logan Avenue", city: "Toronto", addressProvince: "ON", postalCode: "m4m2m7" }));
    expect([e.occupation, e.postalCode, e.addressProvince]).toEqual(["Baker", "M4M 2M7", "ON"]);
    const run = (await getPayRun(ctx, (await createDraftPayRun(ctx, { ...periods[0]!, lines: [{ employeeId: e.id }] })).id))!;
    expect([run.stubs[0]!.occupation, run.stubs[0]!.bankInstitution]).toEqual(["Baker", "001"]);
  });
});
