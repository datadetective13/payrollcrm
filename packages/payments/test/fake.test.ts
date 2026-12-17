import { describe, expect, it } from "vitest";
import { FakePaymentsProvider } from "../src/fake";
import { validateBankAccount } from "../src/validation";

const good = { institution: "001", transit: "12345", account: "1234567", holderName: "Maple Bakery Inc." };
const pad = { signedAt: new Date(), signerName: "Owner", signerIp: "127.0.0.1", agreementVersion: "2026-01" };

describe("validateBankAccount", () => {
  it("accepts a well-formed account", () => expect(validateBankAccount(good)).toEqual([]));
  it("rejects bad formats", () => {
    expect(validateBankAccount({ ...good, institution: "1", transit: "abc", account: "12" })).toHaveLength(3);
  });
});

describe("FakePaymentsProvider", () => {
  it("is idempotent: the same key never moves money twice", async () => {
    const p = new FakePaymentsProvider();
    const input = { idempotencyKey: "run-1:debit", companyId: "c1", account: good, pad, amountCents: 500_00, description: "Payroll" };
    const a = await p.debitEmployer(input);
    const b = await p.debitEmployer(input);
    expect(b.id).toBe(a.id);
  });

  it("simulates an NSF return on the employer debit", async () => {
    const p = new FakePaymentsProvider();
    const t = await p.debitEmployer({ idempotencyKey: "k", companyId: "c1", account: { ...good, account: "1230000" }, pad, amountCents: 100, description: "x" });
    p.settleAll();
    expect(await p.getTransfer(t.id)).toMatchObject({ status: "returned", returnReason: "NSF" });
  });

  it("settles normal transfers", async () => {
    const p = new FakePaymentsProvider();
    const t = await p.payEmployee({ idempotencyKey: "k2", companyId: "c1", employeeId: "e1", account: good, amountCents: 2000_00, payDate: new Date(), description: "Pay" });
    p.settleAll();
    expect((await p.getTransfer(t.id)).status).toBe("settled");
  });

  it("rejects non-integer or non-positive amounts", async () => {
    const p = new FakePaymentsProvider();
    await expect(p.remitToGovernment({ idempotencyKey: "r", companyId: "c1", agency: "CRA", agencyAccount: "123456789RP0001", periodEnd: new Date(), amountCents: 10.5 })).rejects.toThrow();
    await expect(p.remitToGovernment({ idempotencyKey: "r2", companyId: "c1", agency: "CRA", agencyAccount: "123456789RP0001", periodEnd: new Date(), amountCents: 0 })).rejects.toThrow();
  });
});
