import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../src/client";
import { recordAudit } from "../src/audit";
import { ForbiddenError, requireMembership, tenantDb } from "../src/tenant";

const db = createPrismaClient(process.env["DATABASE_URL"]!);
const run = randomUUID().slice(0, 8);
let companyA: string, companyB: string, userId: string;

beforeAll(async () => {
  const [a, b] = await Promise.all([
    db.company.create({ data: { legalName: `A ${run}`, province: "ON" } }),
    db.company.create({ data: { legalName: `B ${run}`, province: "BC" } }),
  ]);
  companyA = a.id;
  companyB = b.id;
  const user = await db.user.create({ data: { id: randomUUID(), name: "Test", email: `t-${run}@example.test` } });
  userId = user.id;
  await db.membership.create({ data: { userId, companyId: companyA, role: "ADMIN" } });
});

afterAll(async () => {
  await db.membership.deleteMany({ where: { userId } });
  await db.user.delete({ where: { id: userId } });
  await db.$disconnect();
});

describe("tenantDb", () => {
  it("only returns rows for its own company", async () => {
    const asB = tenantDb(db, companyB);
    expect(await asB.membership.findMany({ where: { userId } })).toHaveLength(0);
    const asA = tenantDb(db, companyA);
    expect(await asA.membership.findMany({ where: { userId } })).toHaveLength(1);
  });

  it("cannot read another company's row even by id", async () => {
    const m = await db.membership.findFirstOrThrow({ where: { userId } });
    expect(await tenantDb(db, companyB).membership.findUnique({ where: { id: m.id } })).toBeNull();
  });

  it("forces companyId on create, ignoring what the caller passed", async () => {
    const ev = await tenantDb(db, companyA).auditEvent.create({
      data: { companyId: companyB, actorId: "test", action: "test.created", entityType: "Test", entityId: run },
    });
    expect(ev.companyId).toBe(companyA);
  });
});

describe("requireMembership", () => {
  it("allows members with the right role", async () => {
    await expect(requireMembership(db, userId, companyA, ["ADMIN", "OWNER"])).resolves.toMatchObject({ role: "ADMIN" });
  });
  it("rejects non-members and wrong roles", async () => {
    await expect(requireMembership(db, userId, companyB)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(requireMembership(db, userId, companyA, ["OWNER"])).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("audit log", () => {
  it("redacts sensitive fields", async () => {
    const ev = await recordAudit(db, {
      companyId: companyA, actorId: userId, action: "employee.bank_changed", entityType: "Employee", entityId: run,
      changes: { before: { accountNumber: "1234567" }, after: { accountNumber: "7654321", institution: "001" } },
    });
    expect(JSON.stringify(ev.changes)).not.toContain("7654321");
    expect(ev.changes).toMatchObject({ after: { accountNumber: "[REDACTED]", institution: "001" } });
  });

  it("is append-only at the database level", async () => {
    const ev = await recordAudit(db, { actorId: "test", action: "x", entityType: "T", entityId: run });
    await expect(db.auditEvent.update({ where: { id: ev.id }, data: { action: "y" } })).rejects.toThrow(/append-only/);
    await expect(db.auditEvent.delete({ where: { id: ev.id } })).rejects.toThrow(/append-only/);
  });
});
