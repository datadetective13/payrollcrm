-- CreateEnum
CREATE TYPE "PayFrequency" AS ENUM ('WEEKLY', 'BIWEEKLY', 'SEMIMONTHLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "PayType" AS ENUM ('SALARY', 'HOURLY');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('ACTIVE', 'TERMINATED');

-- CreateEnum
CREATE TYPE "PayRunStatus" AS ENUM ('DRAFT', 'APPROVED', 'FUNDING_FAILED', 'PAID');

-- CreateEnum
CREATE TYPE "MovementKind" AS ENUM ('EMPLOYER_DEBIT', 'EMPLOYEE_PAYOUT', 'CRA_REMITTANCE');

-- CreateEnum
CREATE TYPE "MovementStatus" AS ENUM ('PENDING', 'SETTLED', 'RETURNED', 'FAILED');

-- CreateEnum
CREATE TYPE "RemittanceStatus" AS ENUM ('SCHEDULED', 'PAID');

-- AlterTable
ALTER TABLE "company" ADD COLUMN     "bankAccountEncrypted" TEXT,
ADD COLUMN     "bankAccountLast4" TEXT,
ADD COLUMN     "bankInstitution" TEXT,
ADD COLUMN     "bankTransit" TEXT,
ADD COLUMN     "bankVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "padSignedAt" TIMESTAMP(3),
ADD COLUMN     "padSignerIp" TEXT,
ADD COLUMN     "padSignerName" TEXT,
ADD COLUMN     "padVersion" TEXT,
ADD COLUMN     "payFrequency" "PayFrequency" NOT NULL DEFAULT 'BIWEEKLY';

-- CreateTable
CREATE TABLE "employee" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "province" "Province" NOT NULL DEFAULT 'ON',
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "startDate" DATE NOT NULL,
    "payType" "PayType" NOT NULL,
    "payRate" DECIMAL(14,2) NOT NULL,
    "defaultHours" DECIMAL(8,2),
    "sinEncrypted" TEXT NOT NULL,
    "sinLast4" TEXT NOT NULL,
    "bankInstitution" TEXT NOT NULL,
    "bankTransit" TEXT NOT NULL,
    "bankAccountEncrypted" TEXT NOT NULL,
    "bankAccountLast4" TEXT NOT NULL,
    "td1FederalClaim" DECIMAL(14,2),
    "td1OntarioClaim" DECIMAL(14,2),
    "additionalTax" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cppExempt" BOOLEAN NOT NULL DEFAULT false,
    "eiExempt" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pay_run" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "payDate" DATE NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "frequency" "PayFrequency" NOT NULL,
    "status" "PayRunStatus" NOT NULL DEFAULT 'DRAFT',
    "taxYear" INTEGER NOT NULL,
    "totalGross" DECIMAL(14,2) NOT NULL,
    "totalNet" DECIMAL(14,2) NOT NULL,
    "totalEmployeeDeductions" DECIMAL(14,2) NOT NULL,
    "totalEmployerCost" DECIMAL(14,2) NOT NULL,
    "totalRemittance" DECIMAL(14,2) NOT NULL,
    "totalFunding" DECIMAL(14,2) NOT NULL,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pay_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pay_stub" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "payRunId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "hours" DECIMAL(8,2),
    "regularPay" DECIMAL(14,2) NOT NULL,
    "bonus" DECIMAL(14,2) NOT NULL,
    "gross" DECIMAL(14,2) NOT NULL,
    "pensionable" DECIMAL(14,2) NOT NULL,
    "insurable" DECIMAL(14,2) NOT NULL,
    "cpp" DECIMAL(14,2) NOT NULL,
    "cpp2" DECIMAL(14,2) NOT NULL,
    "ei" DECIMAL(14,2) NOT NULL,
    "federalTax" DECIMAL(14,2) NOT NULL,
    "provincialTax" DECIMAL(14,2) NOT NULL,
    "net" DECIMAL(14,2) NOT NULL,
    "employerCpp" DECIMAL(14,2) NOT NULL,
    "employerCpp2" DECIMAL(14,2) NOT NULL,
    "employerEi" DECIMAL(14,2) NOT NULL,
    "factors" JSONB NOT NULL,
    "employeeName" TEXT NOT NULL,
    "bankLast4" TEXT NOT NULL,

    CONSTRAINT "pay_stub_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "money_movement" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "payRunId" TEXT NOT NULL,
    "kind" "MovementKind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "MovementStatus" NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL,
    "providerRef" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "returnReason" TEXT,
    "payStubId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "money_movement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "remittance" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "payRunId" TEXT NOT NULL,
    "agency" TEXT NOT NULL DEFAULT 'CRA',
    "periodMonth" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "RemittanceStatus" NOT NULL DEFAULT 'SCHEDULED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "remittance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_companyId_idx" ON "employee"("companyId");

-- CreateIndex
CREATE INDEX "pay_run_companyId_payDate_idx" ON "pay_run"("companyId", "payDate");

-- CreateIndex
CREATE INDEX "pay_stub_companyId_employeeId_idx" ON "pay_stub"("companyId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "pay_stub_payRunId_employeeId_key" ON "pay_stub"("payRunId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "money_movement_idempotencyKey_key" ON "money_movement"("idempotencyKey");

-- CreateIndex
CREATE INDEX "money_movement_companyId_payRunId_idx" ON "money_movement"("companyId", "payRunId");

-- CreateIndex
CREATE INDEX "remittance_companyId_periodMonth_idx" ON "remittance"("companyId", "periodMonth");

-- AddForeignKey
ALTER TABLE "employee" ADD CONSTRAINT "employee_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_run" ADD CONSTRAINT "pay_run_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_stub" ADD CONSTRAINT "pay_stub_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_stub" ADD CONSTRAINT "pay_stub_payRunId_fkey" FOREIGN KEY ("payRunId") REFERENCES "pay_run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pay_stub" ADD CONSTRAINT "pay_stub_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_movement" ADD CONSTRAINT "money_movement_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "money_movement" ADD CONSTRAINT "money_movement_payRunId_fkey" FOREIGN KEY ("payRunId") REFERENCES "pay_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remittance" ADD CONSTRAINT "remittance_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "remittance" ADD CONSTRAINT "remittance_payRunId_fkey" FOREIGN KEY ("payRunId") REFERENCES "pay_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
