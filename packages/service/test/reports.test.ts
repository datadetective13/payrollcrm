import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, tenantDb } from "@payroll/db";
import { FakePaymentsProvider } from "@payroll/payments";
import {
  approvePayRun, createDraftPayRun, createEmployee, getPayRun, payPeriodRegister, processFunding, recordReportExport,
  reportPayRuns, reportYears, updatePayrollSettings, type ServiceContext,
} from "../src";

const db = createPrismaClient(process.env["DATABASE_URL"]!);
const actorId = randomUUID();
const provider = () => new FakePaymentsProvider();
const d = (s: string) => new Date(`${s}T00:00:00Z`);

async function newCompany(): Promise<ServiceContext> {
  const company = await db.company.create({ data: { legalName: `Reports Co ${randomUUID().slice(0, 6)}`, province: "ON" } });
  const ctx: ServiceContext = { db, tdb: tenantDb(db, company.id), companyId: company.id, actorId, actorIp: "127.0.0.1" };
  await updatePayrollSettings(ctx, {
    payFrequency: "BIWEEKLY", craPayrollAccount: "123456789RP0001",
    bankInstitution: "001", bankTransit: "12345", bankAccount: "7654321", padSignerName: "Owner", padAccepted: true,
  });
  return ctx;
}

const bank = { bankInstitution: "004", bankTransit: "54321", bankAccount: "1234567" };
const runs = [
  { payDate: "2026-06-12", periodStart: "2026-05-24", periodEnd: "2026-06-06" },
  { payDate: "2026-06-26", periodStart: "2026-06-07", periodEnd: "2026-06-20" },
];

async function pay(ctx: ServiceContext, id: string) {
  await approvePayRun(ctx, provider(), id);
  await processFunding(ctx, provider(), id);
}

beforeAll(async () => {
  await db.user.create({ data: { id: actorId, name: "Reports Tester", email: `reports-${actorId}@example.test` } });
});
afterAll(async () => {
  await db.$disconnect();
});

describe("pay period register", () => {
  it("one pay run: per-person amounts add up to the run, with the employer's share and contractors", async () => {
    const ctx = await newCompany();
    const ana = await createEmployee(ctx, { firstName: "Ana", lastName: "Silva", startDate: "2026-01-05", payType: "SALARY", payRate: "78000", sin: "130 692 544", ...bank });
    const ben = await createEmployee(ctx, { firstName: "Ben", lastName: "Tremblay", startDate: "2026-01-05", payType: "HOURLY", payRate: "25", sin: "123 456 782", ...bank });
    const olivia = await createEmployee(ctx, {
      workerType: "CONTRACTOR", firstName: "Olivia", lastName: "Chen", startDate: "2026-01-05", payType: "FIXED", payRate: "850", paymentMethod: "CHEQUE",
    });
    const draft = await createDraftPayRun(ctx, { ...runs[0]!, lines: [{ employeeId: ana.id, bonus: "200" }, { employeeId: ben.id, hours: "80" }, { employeeId: olivia.id }] });

    // A draft can be reviewed on its own before it's approved.
    const reg = (await payPeriodRegister(ctx, { runId: draft.id }))!;
    const run = (await getPayRun(ctx, draft.id))!;
    expect(reg.runs).toHaveLength(1);
    expect(reg.runs[0]!.status).toBe("DRAFT");
    expect(reg.rows.map((r) => r.employeeName)).toEqual(["Ana Silva", "Ben Tremblay", "Olivia Chen"]);
    expect(reg.totals.gross.toFixed2()).toBe(Number(run.totalGross).toFixed(2));
    expect(reg.totals.net.toFixed2()).toBe(Number(run.totalNet).toFixed(2));

    const a = reg.rows.find((r) => r.employeeName === "Ana Silva")!;
    const b = reg.rows.find((r) => r.employeeName === "Ben Tremblay")!;
    const o = reg.rows.find((r) => r.employeeName === "Olivia Chen")!;
    expect(a.bonus.toFixed2()).toBe("200.00");
    expect(a.hours).toBeNull();
    expect(b.hours!.toFixed2()).toBe("80.00");
    expect(b.regular.toFixed2()).toBe("2000.00");
    expect(b.vacation.toFixed2()).toBe("80.00"); // 4% paid out each pay
    expect(b.gross.toFixed2()).toBe("2080.00");
    // Every row balances: gross − deductions = net; gross + employer share = cost.
    for (const r of reg.rows) {
      expect(r.gross.minus(r.deductions).toFixed2()).toBe(r.net.toFixed2());
      expect(r.gross.plus(r.employerCpp).plus(r.employerEi).toFixed2()).toBe(r.cost.toFixed2());
    }
    expect([o.workerType, o.gross.toFixed2(), o.deductions.toFixed2(), o.cost.toFixed2()]).toEqual(["CONTRACTOR", "850.00", "0.00", "850.00"]);
    // What CRA is owed on the run = employee deductions + employer CPP/EI.
    expect(reg.totals.deductions.plus(reg.totals.employerCpp).plus(reg.totals.employerEi).toFixed2()).toBe(Number(run.totalRemittance).toFixed(2));
  });

  it("date range: sums paid runs per person, filters by schedule, and skips drafts", async () => {
    const ctx = await newCompany();
    const ana = await createEmployee(ctx, { firstName: "Ana", lastName: "Silva", startDate: "2026-01-05", payType: "SALARY", payRate: "78000", sin: "130 692 544", ...bank });
    const wes = await createEmployee(ctx, { firstName: "Wes", lastName: "Weekly", startDate: "2026-01-05", payType: "SALARY", payRate: "52000", sin: "123 456 782", payFrequency: "WEEKLY", ...bank });
    for (const r of runs) await pay(ctx, (await createDraftPayRun(ctx, { ...r, lines: [{ employeeId: ana.id }] })).id);
    const weekly = await createDraftPayRun(ctx, { payDate: "2026-06-19", periodStart: "2026-06-07", periodEnd: "2026-06-13", lines: [{ employeeId: wes.id }] });
    await pay(ctx, weekly.id);
    await createDraftPayRun(ctx, { payDate: "2026-07-10", periodStart: "2026-06-21", periodEnd: "2026-07-04", lines: [{ employeeId: ana.id }] }); // draft: not counted

    const june = (await payPeriodRegister(ctx, { from: d("2026-06-01"), to: d("2026-07-31") }))!;
    expect(june.runs.map((r) => r.payDate.toISOString().slice(0, 10))).toEqual(["2026-06-12", "2026-06-19", "2026-06-26"]);
    const ana2 = june.rows.find((r) => r.employeeId === ana.id)!;
    expect(ana2.pays).toBe(2);
    expect(ana2.gross.toFixed2()).toBe("6000.00");
    expect(june.totals.pays).toBe(3);

    const biweekly = (await payPeriodRegister(ctx, { from: d("2026-06-01"), to: d("2026-07-31"), frequency: "BIWEEKLY" }))!;
    expect(biweekly.rows.map((r) => r.employeeId)).toEqual([ana.id]);
    const one = (await payPeriodRegister(ctx, { from: d("2026-06-13"), to: d("2026-06-26") }))!;
    expect(one.runs).toHaveLength(2);

    expect((await reportPayRuns(ctx)).map((r) => r.status)).toEqual(["DRAFT", "PAID", "PAID", "PAID"]);
    expect(await reportYears(ctx, d("2027-01-04"))).toEqual([2027, 2026]);
  });

  it("another company's pay run isn't found, and downloads are audited", async () => {
    const mine = await newCompany();
    const other = await newCompany();
    const e = await createEmployee(other, { firstName: "Ana", lastName: "Silva", startDate: "2026-01-05", payType: "SALARY", payRate: "78000", sin: "130 692 544", ...bank });
    const theirs = await createDraftPayRun(other, { ...runs[0]!, lines: [{ employeeId: e.id }] });
    expect(await payPeriodRegister(mine, { runId: theirs.id })).toBeNull();

    await recordReportExport(mine, "register", "csv", { run: theirs.id });
    const audit = await mine.tdb.auditEvent.findFirst({ where: { action: "report.exported" } });
    expect(audit?.entityId).toBe("register");
  });
});
