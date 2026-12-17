import "server-only";
import { FakePaymentsProvider, type PaymentsProvider } from "@payroll/payments";

/** The payments rail. Only the fake exists until a partner is signed (see PLAN.md §8). */
export function getPaymentsProvider(): PaymentsProvider {
  const name = process.env["PAYMENTS_PROVIDER"] ?? "fake";
  if (name !== "fake") throw new Error(`Unknown PAYMENTS_PROVIDER "${name}"`);
  return new FakePaymentsProvider();
}
