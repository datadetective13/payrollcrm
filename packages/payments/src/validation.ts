import type { BankAccount, Cents } from "./types";

/** Format checks only; ownership is proven by bank verification. */
export function validateBankAccount(a: BankAccount): string[] {
  const errors: string[] = [];
  if (!/^\d{3}$/.test(a.institution)) errors.push("Institution number must be 3 digits");
  if (!/^\d{5}$/.test(a.transit)) errors.push("Transit number must be 5 digits");
  if (!/^\d{7,12}$/.test(a.account)) errors.push("Account number must be 7 to 12 digits");
  if (!a.holderName.trim()) errors.push("Account holder name is required");
  return errors;
}

export function assertCents(amount: Cents): void {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error(`Amount must be a positive whole number of cents, got ${amount}`);
  }
}
