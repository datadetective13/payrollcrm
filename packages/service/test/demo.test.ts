import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, tenantDb } from "@payroll/db";
import { createDemoCompany, getDashboard, lastBiweeklyPayday, nextPayDateAfter, type ServiceContext } from "../src";

const db = createPrismaClient(process.env["DATABASE_URL"]!);
const userId = randomUUID();
const today = new Date("2026-12-17T15:00:00Z"); // a Thursday

beforeAll(async () => {
  await db.user.create({ data: { id: userId, name: "Demo Tester", email: `demo-${userId}@example.test` } });
});
afterAll(async () => {
  await db.$disconnect();
});

describe("demo company", () => {
  it("last payday is the Friday before today", () => {
    expect(lastBiweeklyPayday(today).toISOString().slice(0, 10)).toBe("2026-12-11");
    expect(nextPayDateAfter(new Date("2026-01-15T00:00:00Z"), "SEMIMONTHLY").toISOString().slice(0, 10)).toBe("2026-01-31");
    expect(nextPayDateAfter(new Date("2026-01-31T00:00:00Z"), "SEMIMONTHLY").toISOString().slice(0, 10)).toBe("2026-02-15");
  });

  it("creates 6 months of history with a bounce, a returned deposit and a dashboard to match", { timeout: 60_000 }, async () => {
    const companyId = await createDemoCompany(db, userId, "127.0.0.1", today);
    const ctx: ServiceContext = { db, tdb: tenantDb(db, companyId), companyId, actorId: userId, actorIp: null };

    const runs = await ctx.tdb.payRun.findMany({ orderBy: { payDate: "asc" } });
    expect(runs.filter((r) => r.status === "PAID")).toHaveLength(13);
    expect(runs.filter((r) => r.status === "FUNDING_FAILED")).toHaveLength(1);
    expect(runs.at(-1)!.payDate.toISOString().slice(0, 10)).toBe("2026-12-11");

    // Isaac started in October, so he's only in the later runs. Olivia (contractor) is on every run.
    const first = await ctx.tdb.payStub.count({ where: { payRunId: runs[0]!.id } });
    const lastCount = await ctx.tdb.payStub.count({ where: { payRunId: runs.at(-1)!.id } });
    expect(first).toBe(8);
    expect(lastCount).toBe(9);
    const olivia = await ctx.tdb.payStub.findFirstOrThrow({ where: { payRunId: runs.at(-1)!.id, workerType: "CONTRACTOR" } });
    expect([olivia.paymentMethod, olivia.net.toString(), olivia.cpp.toString()]).toEqual(["CHEQUE", "1150", "0"]); // 850 + the December holiday bonus

    const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });
    expect(company.postalCode).toBe("M4M 2T6");

    const d = await getDashboard(ctx, "BIWEEKLY", today);
    expect(d.employees).toBe(8);
    expect(d.contractors).toBe(1);
    expect(d.paydays.map((p) => p.frequency)).toEqual(["BIWEEKLY"]);
    expect(d.nextPayday.toISOString().slice(0, 10)).toBe("2026-12-25");
    expect(d.returned).toHaveLength(1);
    expect(d.returned[0]!.employeeName).toBe("Ben Tremblay");
    expect(d.failedRuns).toHaveLength(1);
    expect(d.failedRuns[0]!.resolved).toBe(true);
    // November's remittance was due Dec 15 (passed → paid); December's is due Jan 15.
    expect(d.craDue.map((r) => r.dueDate.toISOString().slice(0, 10))).toEqual(["2027-01-15"]);
    expect(d.months).toHaveLength(6);
    expect(d.months.every((x) => x.cost.gt(0))).toBe(true);
  });
});
