// The contract any payments partner must meet. Business code depends only on
// this interface, so swapping partners means writing one new adapter.
//
// Amounts are integer cents at the rail boundary (EFT/PAD files work in cents).
// Every mutating call takes an idempotencyKey: retries must never move money twice.

export type Cents = number;

export interface BankAccount {
  /** 3-digit institution number, e.g. "001" (BMO) */
  institution: string;
  /** 5-digit branch transit number */
  transit: string;
  /** 7–12 digit account number */
  account: string;
  holderName: string;
}

export type TransferStatus =
  | "pending" // submitted to the rail
  | "settled" // funds moved and can no longer be returned in the normal window
  | "returned" // NSF, closed account, stopped payment, etc.
  | "failed"; // rejected before reaching the rail

export interface Transfer {
  id: string; // partner's id
  idempotencyKey: string;
  kind: "debit" | "credit" | "remittance";
  amountCents: Cents;
  status: TransferStatus;
  returnReason?: string;
  createdAt: Date;
  expectedSettlementDate: Date;
}

export interface PadAgreement {
  /** When and how the payor agreed (Payments Canada Rule H1 requires keeping this). */
  signedAt: Date;
  signerName: string;
  signerIp: string;
  agreementVersion: string;
}

export interface PaymentsProvider {
  readonly name: string;

  /** Confirms the employer owns the account (micro-deposits or instant bank verification). */
  startBankVerification(input: { companyId: string; account: BankAccount }): Promise<{ verificationId: string }>;
  getBankVerification(verificationId: string): Promise<{ status: "pending" | "verified" | "failed" }>;

  /** Pre-authorized debit from the employer into the settlement/trust account. */
  debitEmployer(input: {
    idempotencyKey: string;
    companyId: string;
    account: BankAccount;
    pad: PadAgreement;
    amountCents: Cents;
    description: string;
  }): Promise<Transfer>;

  /** EFT credit (direct deposit) from the settlement account to an employee. */
  payEmployee(input: {
    idempotencyKey: string;
    companyId: string;
    employeeId: string;
    account: BankAccount;
    amountCents: Cents;
    payDate: Date;
    description: string;
  }): Promise<Transfer>;

  /** Source-deduction remittance to CRA (or Revenu Québec later). */
  remitToGovernment(input: {
    idempotencyKey: string;
    companyId: string;
    agency: "CRA" | "RQ";
    /** e.g. CRA payroll program account "123456789RP0001" */
    agencyAccount: string;
    periodEnd: Date;
    amountCents: Cents;
  }): Promise<Transfer>;

  getTransfer(id: string): Promise<Transfer>;
}
