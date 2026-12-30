-- T4 box 45: employer-offered dental benefits code (1-5), chosen in payroll settings.
ALTER TABLE "company" ADD COLUMN "dentalBenefitsCode" SMALLINT;
ALTER TABLE "company" ADD CONSTRAINT "company_dentalBenefitsCode_check" CHECK ("dentalBenefitsCode" BETWEEN 1 AND 5);
