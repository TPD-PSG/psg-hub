-- Approval limits and payment-run approval (13 Dec 2026)
ALTER TABLE "CompanyInvoice" ADD COLUMN "typedById" INTEGER;
ALTER TABLE "CompanyInvoice" ADD COLUMN "okById" INTEGER;
ALTER TABLE "CompanyInvoice" ADD COLUMN "okAt" DATETIME;
ALTER TABLE "PaymentRun" ADD COLUMN "approvedById" INTEGER;
ALTER TABLE "PaymentRun" ADD COLUMN "approvedAt" DATETIME;
ALTER TABLE "PaymentRun" ADD COLUMN "wiseAt" DATETIME;
ALTER TABLE "PaymentRun" ADD COLUMN "wiseById" INTEGER;
CREATE TABLE "EntityBankChange" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "byId" INTEGER,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EntityBankChange_entityId_idx" ON "EntityBankChange"("entityId");
-- Bank details Finance typed before today count as checked by whoever typed them; from now on any
-- change needs checking by someone else (or by someone who can pay alone) before the Wise file pays it.
UPDATE "SupplierBank" SET "checkedAt" = "changedAt", "checkedById" = "updatedById" WHERE "byThemselves" = 0 AND "checkedAt" IS NULL;
-- Draft runs made before today: approved by whoever made them, as before
UPDATE "PaymentRun" SET "approvedById" = "createdById", "approvedAt" = "createdAt" WHERE "status" = 'draft';
-- Crew VAT on self-bills only once Finance confirms it (13 Dec 2026); earlier signatures count as confirmed
ALTER TABLE "CrewSelfBillAgreement" ADD COLUMN "vatConfirmedAt" DATETIME;
ALTER TABLE "CrewSelfBillAgreement" ADD COLUMN "vatConfirmedBy" INTEGER;
UPDATE "CrewSelfBillAgreement" SET "vatConfirmedAt" = "signedAt" WHERE "vatRegistered" = 1;
