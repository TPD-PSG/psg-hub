-- PM fee and retainer billing (12 Dec 2026, Toby): fee stages payable on a production milestone and linked to
-- the sales invoice made for them; a weekly retainer per playing week, billed monthly.
ALTER TABLE "FeeStage" ADD COLUMN "milestone" TEXT;
ALTER TABLE "FeeStage" ADD COLUMN "offsetDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "FeeStage" ADD COLUMN "invoiceId" INTEGER REFERENCES "CompanyInvoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "FeeStage_invoiceId_key" ON "FeeStage"("invoiceId");
ALTER TABLE "Production" ADD COLUMN "retainerWeekly" REAL;

CREATE TABLE "RetainerBill" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "weeks" TEXT NOT NULL,
    "invoiceId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RetainerBill_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RetainerBill_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RetainerBill_invoiceId_key" ON "RetainerBill"("invoiceId");
CREATE INDEX "RetainerBill_productionId_month_idx" ON "RetainerBill"("productionId", "month");

CREATE TABLE "RetainerWeek" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "weekStart" TEXT NOT NULL,
    "charge" BOOLEAN NOT NULL,
    CONSTRAINT "RetainerWeek_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RetainerWeek_productionId_weekStart_key" ON "RetainerWeek"("productionId", "weekStart");
