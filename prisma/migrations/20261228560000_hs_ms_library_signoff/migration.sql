-- AlterTable
ALTER TABLE "HsMsLibrary" ADD COLUMN "counterAt" DATETIME;
ALTER TABLE "HsMsLibrary" ADD COLUMN "counterById" INTEGER;
ALTER TABLE "HsMsLibrary" ADD COLUMN "counterName" TEXT;
ALTER TABLE "HsMsLibrary" ADD COLUMN "counterSignature" TEXT;
ALTER TABLE "HsMsLibrary" ADD COLUMN "reviewDue" DATETIME;
ALTER TABLE "HsMsLibrary" ADD COLUMN "writtenAt" DATETIME;
ALTER TABLE "HsMsLibrary" ADD COLUMN "writtenById" INTEGER;
ALTER TABLE "HsMsLibrary" ADD COLUMN "writtenName" TEXT;

