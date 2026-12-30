-- Vacation pay, and employee address/occupation for the payslip layout.
-- CreateEnum
CREATE TYPE "VacationMode" AS ENUM ('PAID_OUT', 'ACCRUED', 'TIME_OFF');

-- AlterTable
ALTER TABLE "employee" ADD COLUMN     "addressLine1" TEXT,
ADD COLUMN     "addressLine2" TEXT,
ADD COLUMN     "addressProvince" "Province",
ADD COLUMN     "city" TEXT,
ADD COLUMN     "occupation" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "vacationMode" "VacationMode" NOT NULL DEFAULT 'TIME_OFF',
ADD COLUMN     "vacationRate" DECIMAL(5,4);

-- AlterTable
ALTER TABLE "pay_stub" ADD COLUMN     "bankInstitution" TEXT,
ADD COLUMN     "occupation" TEXT,
ADD COLUMN     "vacationAccrued" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "vacationPay" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "vacationRate" DECIMAL(5,4),
ADD COLUMN     "vacationTaken" DECIMAL(14,2) NOT NULL DEFAULT 0;


-- Ontario: hourly employees get at least 4% vacation pay; pay it out with each pay, as most hourly
-- payrolls do. Salaried employees keep TIME_OFF (vacation taken with regular salary).
UPDATE "employee" SET "vacationMode" = 'PAID_OUT' WHERE "workerType" = 'EMPLOYEE' AND "payType" = 'HOURLY';

-- Payslips already issued keep the bank institution of the account they were paid to.
UPDATE "pay_stub" s SET "bankInstitution" = e."bankInstitution" FROM "employee" e WHERE e."id" = s."employeeId" AND s."bankLast4" <> '';
