import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, tenantDb } from "@payroll/db";
import { FakePaymentsProvider } from "@payroll/payments";
import {
  approvePayRun, createDraftPayRun, createEmployee, employerCostSummary, getPayRun, payPeriodRegister, processFunding, recordReportExport,
  reportPayRuns, reportYears, updateDentalBenefitsCode, updatePayrollSettings, vacationBalances, vacationLiability, yearEndSlips,
  deactivateEmployee, type ServiceContext,
} from "../src";
import { Money } from "@payroll/payroll-engine";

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

describe("year-end T4 and T4A", () => {
  it("adds up each employee's boxes, caps boxes 24 and 26, and reconciles the T4 Summary with remittances", async () => {
    const ctx = await newCompany();
    const ana = await createEmployee(ctx, { firstName: "Ana", lastName: "Silva", startDate: "2026-01-05", payType: "SALARY", payRate: "78000", sin: "130 692 544", ...bank });
    const ben = await createEmployee(ctx, { firstName: "Ben", lastName: "Tremblay", startDate: "2026-01-05", payType: "HOURLY", payRate: "25", sin: "123 456 782", ...bank });
    const olivia = await createEmployee(ctx, { workerType: "CONTRACTOR", firstName: "Olivia", lastName: "Chen", startDate: "2026-01-05", payType: "FIXED", payRate: "850", paymentMethod: "CHEQUE", businessNumber: "812345678RT0001" });
    const sam = await createEmployee(ctx, { workerType: "CONTRACTOR", firstName: "Sam", lastName: "Small", startDate: "2026-01-05", payType: "FIXED", payRate: "400", paymentMethod: "CHEQUE" });
    // Ana gets a big bonus so her earnings pass both the EI and the CPP2 ceilings.
    const first = await createDraftPayRun(ctx, { ...runs[0]!, lines: [{ employeeId: ana.id, bonus: "90000" }, { employeeId: ben.id, hours: "80" }, { employeeId: olivia.id }, { employeeId: sam.id }] });
    await pay(ctx, first.id);
    const second = await createDraftPayRun(ctx, { ...runs[1]!, lines: [{ employeeId: ana.id }, { employeeId: ben.id, hours: "70" }, { employeeId: olivia.id }] });
    await pay(ctx, second.id);
    await createDraftPayRun(ctx, { payDate: "2026-07-10", periodStart: "2026-06-21", periodEnd: "2026-07-04", lines: [{ employeeId: ana.id }] }); // draft: left out

    const y = (await yearEndSlips(ctx, 2026))!;
    const [r1, r2] = [(await getPayRun(ctx, first.id))!, (await getPayRun(ctx, second.id))!];
    const stubs = [...r1.stubs, ...r2.stubs];
    const sumOf = (id: string, f: (s: (typeof stubs)[number]) => string) => Money.sum(stubs.filter((s) => s.employeeId === id).map(f)).toFixed2();

    expect(y.t4.map((t) => t.name)).toEqual(["Ana Silva", "Ben Tremblay"]);
    const a = y.t4.find((t) => t.employeeId === ana.id)!;
    const b = y.t4.find((t) => t.employeeId === ben.id)!;
    expect(a.box14.toFixed2()).toBe(sumOf(ana.id, (s) => s.gross.toString()));
    expect(a.box16.toFixed2()).toBe(sumOf(ana.id, (s) => s.cpp.toString()));
    expect(a.box16A.gt(0)).toBe(true); // past the first ceiling
    expect(a.box22.toFixed2()).toBe(sumOf(ana.id, (s) => Money.of(s.federalTax.toString()).plus(s.provincialTax.toString()).toFixed2()));
    expect(a.box24!.toFixed2()).toBe("68900.00"); // 2026 maximum insurable earnings
    expect(a.box26!.toFixed2()).toBe("85000.00"); // 2026 YAMPE
    expect(b.box24!.toFixed2()).toBe(b.box14.toFixed2()); // under both ceilings: all of it
    expect(b.box26!.toFixed2()).toBe(b.box14.toFixed2());

    const sum = y.t4Summary;
    expect(sum.slips).toBe(2);
    expect(sum.box14.toFixed2()).toBe(a.box14.plus(b.box14).toFixed2());
    // Line 80 is everything withheld plus the employer's share: exactly what was remitted.
    expect(sum.line80.toFixed2()).toBe(Money.of(r1.totalRemittance.toString()).plus(r2.totalRemittance.toString()).toFixed2());
    expect(sum.line82.toFixed2()).toBe(sum.line80.toFixed2());
    expect(sum.difference.isZero()).toBe(true);
    expect(sum.scheduled.toFixed2()).toBe(sum.line82.toFixed2()); // nothing sent yet in tests

    // Contractors: T4A box 048 when fees are over $500.
    const o = y.t4a.find((c) => c.employeeId === olivia.id)!;
    const s = y.t4a.find((c) => c.employeeId === sam.id)!;
    expect([o.box048.toFixed2(), o.slipRequired, o.businessNumber]).toEqual(["1700.00", true, "812345678RT0001"]);
    expect([s.box048.toFixed2(), s.slipRequired]).toEqual(["400.00", false]);
    expect([y.t4aSummary.slips, y.t4aSummary.box048.toFixed2()]).toEqual([1, "1700.00"]);
    expect(y.deadline.toISOString().slice(0, 10)).toBe("2027-02-28");
  });

  it("an empty year has no slips; a year without CRA rates isn't supported", async () => {
    const ctx = await newCompany();
    const y = (await yearEndSlips(ctx, 2027))!;
    expect([y.t4.length, y.t4a.length, y.t4Summary.line80.toFixed2()]).toEqual([0, 0, "0.00"]);
    expect(y.box45).toBeNull(); // not chosen yet
    expect(y.deadline.toISOString().slice(0, 10)).toBe("2028-02-29"); // leap year
    expect(await yearEndSlips(ctx, 2019)).toBeNull();
  });
});

describe("T4 box 45 dental benefits", () => {
  it("is a company setting (codes 1-5), audited, and shows on the year-end figures", async () => {
    const ctx = await newCompany();
    await expect(updateDentalBenefitsCode(ctx, "6")).rejects.toThrow(/dental coverage/);
    await expect(updateDentalBenefitsCode(ctx, "")).rejects.toThrow(/dental coverage/);
    await updateDentalBenefitsCode(ctx, "1");
    await updateDentalBenefitsCode(ctx, "3");
    expect((await yearEndSlips(ctx, 2026))!.box45).toBe(3);
    const audits = await ctx.tdb.auditEvent.findMany({ where: { action: "company.dental_benefits_updated" }, orderBy: { id: "asc" } }); // uuid v7: in creation order
    expect(audits.map((a) => a.changes)).toEqual([
      { before: { dentalBenefitsCode: null }, after: { dentalBenefitsCode: 1 } },
      { before: { dentalBenefitsCode: 1 }, after: { dentalBenefitsCode: 3 } },
    ]);
  });
});

describe("employer cost summary", () => {
  it("adds the employer's CPP and EI to gross pay, by month and by person, paid runs only", async () => {
    const ctx = await newCompany();
    const ana = await createEmployee(ctx, { firstName: "Ana", lastName: "Silva", startDate: "2026-01-05", payType: "SALARY", payRate: "78000", sin: "130 692 544", ...bank });
    const olivia = await createEmployee(ctx, { workerType: "CONTRACTOR", firstName: "Olivia", lastName: "Chen", startDate: "2026-01-05", payType: "FIXED", payRate: "850", paymentMethod: "CHEQUE" });
    const june = [
      await createDraftPayRun(ctx, { ...runs[0]!, lines: [{ employeeId: ana.id }, { employeeId: olivia.id }] }),
      await createDraftPayRun(ctx, { ...runs[1]!, lines: [{ employeeId: ana.id }] }),
    ];
    for (const r of june) await pay(ctx, r.id);
    const july = await createDraftPayRun(ctx, { payDate: "2026-07-10", periodStart: "2026-06-21", periodEnd: "2026-07-04", lines: [{ employeeId: ana.id }] });
    await pay(ctx, july.id);
    await createDraftPayRun(ctx, { payDate: "2026-07-24", periodStart: "2026-07-05", periodEnd: "2026-07-18", lines: [{ employeeId: ana.id }] }); // draft

    const c = await employerCostSummary(ctx, 2026);
    expect(c.months.map((x) => [x.month, x.payRuns, x.people])).toEqual([["2026-06", 2, 2], ["2026-07", 1, 1]]);
    // The same numbers the pay period register gives for the year.
    const reg = (await payPeriodRegister(ctx, { from: d("2026-01-01"), to: d("2026-12-31") }))!;
    expect(c.totals.gross.toFixed2()).toBe(reg.totals.gross.toFixed2());
    expect(c.totals.employerCpp.toFixed2()).toBe(reg.totals.employerCpp.toFixed2());
    expect(c.totals.cost.toFixed2()).toBe(reg.totals.cost.toFixed2());
    expect([c.totals.payRuns, c.totals.people]).toEqual([3, 2]);
    for (const r of [...c.months, ...c.people]) expect(r.gross.plus(r.employerCpp).plus(r.employerEi).toFixed2()).toBe(r.cost.toFixed2());

    const a = c.people.find((p) => p.employeeId === ana.id)!;
    const o = c.people.find((p) => p.employeeId === olivia.id)!;
    expect([a.pays, a.gross.toFixed2()]).toEqual([3, "9000.00"]);
    expect(a.employerCpp.gt(0) && a.employerEi.gt(0)).toBe(true);
    expect([o.workerType, o.cost.toFixed2(), o.employerCpp.toFixed2()]).toEqual(["CONTRACTOR", "850.00", "0.00"]);
    expect((await employerCostSummary(ctx, 2027)).months).toEqual([]);
  });
});

describe("vacation pay owed", () => {
  it("rolls banked vacation pay forward by year, and flags people who left with a balance", async () => {
    const ctx = await newCompany();
    const hourly = { lastName: "Tremblay", startDate: "2025-09-15", payType: "HOURLY" as const, payRate: "25", defaultHours: "80", ...bank };
    const hannah = await createEmployee(ctx, { ...hourly, firstName: "Hannah", sin: "193456787", vacationMode: "ACCRUED" });
    const leo = await createEmployee(ctx, { ...hourly, firstName: "Leo", sin: "130 692 544", vacationMode: "ACCRUED" });
    const ben = await createEmployee(ctx, { ...hourly, firstName: "Ben", sin: "123 456 782", vacationMode: "PAID_OUT" });
    // 80 h × $25 = $2,000 a pay; 4% banked = $80.
    const first = await createDraftPayRun(ctx, { ...runs[0]!, lines: [{ employeeId: hannah.id }, { employeeId: leo.id }, { employeeId: ben.id }] });
    await pay(ctx, first.id);
    const second = await createDraftPayRun(ctx, { ...runs[1]!, lines: [{ employeeId: hannah.id, vacationPayout: "60" }] });
    await pay(ctx, second.id);
    await createDraftPayRun(ctx, { payDate: "2026-07-10", periodStart: "2026-06-21", periodEnd: "2026-07-04", lines: [{ employeeId: hannah.id }] }); // draft
    await deactivateEmployee(ctx, leo.id, "2026-06-20");

    const today = d("2026-12-31");
    const v = await vacationLiability(ctx, 2026, today);
    const row = (id: string) => v.rows.find((r) => r.employeeId === id);
    expect(v.rows.map((r) => r.name)).toEqual(["Tremblay, Hannah", "Tremblay, Leo"]); // Ben's is paid every pay
    const h = row(hannah.id)!;
    expect([h.opening, h.accrued, h.taken, h.closing].map((x) => x.toFixed2())).toEqual(["0.00", "160.00", "60.00", "100.00"]);
    expect([h.pays, h.rate, h.active, h.leftOwed]).toEqual([2, "0.04", true, false]);
    const l = row(leo.id)!;
    expect([l.closing.toFixed2(), l.active, l.leftOwed]).toEqual(["80.00", false, true]);
    expect(v.totals.closing.toFixed2()).toBe("180.00");
    // Matches the vacation bank shown on the employee page.
    expect((await vacationBalances(ctx, [hannah.id])).get(hannah.id)).toBe("100.00");

    // The next year opens with what was owed; the year before had nothing.
    const next = await vacationLiability(ctx, 2027, d("2027-03-01"));
    expect(next.rows.map((r) => [r.opening.toFixed2(), r.accrued.toFixed2(), r.closing.toFixed2(), r.pays])).toEqual([["100.00", "0.00", "100.00", 0], ["80.00", "0.00", "80.00", 0]]);
    expect(next.totals.opening.toFixed2()).toBe("180.00");
    expect((await vacationLiability(ctx, 2025, today)).rows).toEqual([]);
  });
});
