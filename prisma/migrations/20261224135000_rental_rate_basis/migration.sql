-- AlterTable
ALTER TABLE "RentalHire" ADD COLUMN "chargeWeeks" REAL;
ALTER TABLE "RentalHire" ADD COLUMN "rateBasis" TEXT;

-- AlterTable
ALTER TABLE "RentalHireLine" ADD COLUMN "rateBasis" TEXT;

-- AlterTable
ALTER TABLE "RentalHireSection" ADD COLUMN "chargeWeeks" REAL;

