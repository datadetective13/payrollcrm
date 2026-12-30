-- Worker setup (type, own pay frequency, payment method, end date) and company address/contact.

-- CreateEnum
CREATE TYPE "WorkerType" AS ENUM ('EMPLOYEE', 'CONTRACTOR');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('DIRECT_DEPOSIT', 'CHEQUE', 'CASH');

-- "Terminated" becomes "Inactive": rename in place so existing rows keep their status.
ALTER TYPE "EmployeeStatus" RENAME VALUE 'TERMINATED' TO 'INACTIVE';

-- Contractors can be paid a fixed amount per pay.
ALTER TYPE "PayType" ADD VALUE 'FIXED';

-- AlterTable
ALTER TABLE "company" ADD COLUMN     "addressLine1" TEXT,
ADD COLUMN     "addressLine2" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "contactEmail" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "postalCode" TEXT;

-- AlterTable
ALTER TABLE "employee" ADD COLUMN     "businessNumber" TEXT,
ADD COLUMN     "endDate" DATE,
ADD COLUMN     "payFrequency" "PayFrequency" NOT NULL DEFAULT 'BIWEEKLY',
ADD COLUMN     "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'DIRECT_DEPOSIT',
ADD COLUMN     "workerType" "WorkerType" NOT NULL DEFAULT 'EMPLOYEE',
ALTER COLUMN "sinEncrypted" DROP NOT NULL,
ALTER COLUMN "sinLast4" DROP NOT NULL,
ALTER COLUMN "bankInstitution" DROP NOT NULL,
ALTER COLUMN "bankTransit" DROP NOT NULL,
ALTER COLUMN "bankAccountEncrypted" DROP NOT NULL,
ALTER COLUMN "bankAccountLast4" DROP NOT NULL;

-- Existing employees keep being paid on their company's current schedule.
UPDATE "employee" e SET "payFrequency" = c."payFrequency" FROM "company" c WHERE c."id" = e."companyId";

-- AlterTable
ALTER TABLE "pay_stub" ADD COLUMN     "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'DIRECT_DEPOSIT',
ADD COLUMN     "workerType" "WorkerType" NOT NULL DEFAULT 'EMPLOYEE';
