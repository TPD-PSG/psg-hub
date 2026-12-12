-- AlterTable
ALTER TABLE "CompanyInvoice" ADD COLUMN "changedSinceSentAt" DATETIME;
-- CreateTable
CREATE TABLE "SageAdjustment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "invoiceId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "rows" TEXT,
    "note" TEXT NOT NULL,
    "reason" TEXT,
    "byId" INTEGER,
    "sageExportId" INTEGER,
    "doneAt" DATETIME,
    "doneById" INTEGER,
    CONSTRAINT "SageAdjustment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "CompanyInvoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SageAdjustment_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "SageAdjustment_sageExportId_fkey" FOREIGN KEY ("sageExportId") REFERENCES "SageExport" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "SageAdjustment_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
-- CreateIndex
CREATE INDEX "SageAdjustment_invoiceId_idx" ON "SageAdjustment"("invoiceId");
-- CreateIndex
CREATE INDEX "SageAdjustment_sageExportId_idx" ON "SageAdjustment"("sageExportId");
