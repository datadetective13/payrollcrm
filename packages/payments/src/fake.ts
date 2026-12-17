import { randomUUID } from "node:crypto";
import type { BankAccount, PaymentsProvider, Transfer } from "./types";
import { assertCents, validateBankAccount } from "./validation";

/**
 * In-memory provider for development and tests. Lets us build and test the
 * whole money flow (including NSF returns) before a real partner is signed.
 *
 * Magic values for testing failure paths:
 *  - account number ending in "0000" → debit is returned NSF
 *  - account number ending in "9999" → employee deposit is returned (account closed)
 */
export class FakePaymentsProvider implements PaymentsProvider {
  readonly name = "fake";
  private transfers = new Map<string, Transfer>();
  private byKey = new Map<string, string>();

  async startBankVerification({ account }: { account: BankAccount }) {
    const errors = validateBankAccount(account);
    if (errors.length) throw new Error(errors.join("; "));
    return { verificationId: `ver_${randomUUID()}` };
  }

  async getBankVerification() {
    return { status: "verified" as const };
  }

  async debitEmployer(i: Parameters<PaymentsProvider["debitEmployer"]>[0]) {
    return this.create(i.idempotencyKey, "debit", i.amountCents, i.account, "NSF", /0000$/);
  }

  async payEmployee(i: Parameters<PaymentsProvider["payEmployee"]>[0]) {
    return this.create(i.idempotencyKey, "credit", i.amountCents, i.account, "Account closed", /9999$/);
  }

  async remitToGovernment(i: Parameters<PaymentsProvider["remitToGovernment"]>[0]) {
    return this.create(i.idempotencyKey, "remittance", i.amountCents);
  }

  async getTransfer(id: string) {
    const t = this.transfers.get(id);
    if (!t) throw new Error(`Unknown transfer ${id}`);
    return t;
  }

  /** Test helper: advance every pending transfer to its final state. */
  settleAll(): void {
    for (const t of this.transfers.values()) {
      if (t.status === "pending") t.status = t.returnReason ? "returned" : "settled";
    }
  }

  private create(
    idempotencyKey: string,
    kind: Transfer["kind"],
    amountCents: number,
    account?: BankAccount,
    failReason?: string,
    failPattern?: RegExp,
  ): Transfer {
    const existing = this.byKey.get(idempotencyKey);
    if (existing) return this.transfers.get(existing)!;
    assertCents(amountCents);
    if (account) {
      const errors = validateBankAccount(account);
      if (errors.length) throw new Error(errors.join("; "));
    }
    const now = new Date();
    const transfer: Transfer = {
      id: `tr_${randomUUID()}`,
      idempotencyKey,
      kind,
      amountCents,
      status: "pending",
      createdAt: now,
      expectedSettlementDate: new Date(now.getTime() + 2 * 86_400_000),
      ...(account && failPattern?.test(account.account) && failReason ? { returnReason: failReason } : {}),
    };
    this.transfers.set(transfer.id, transfer);
    this.byKey.set(idempotencyKey, transfer.id);
    return transfer;
  }
}
