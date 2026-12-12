-- TWS builds invoiced through Finance (12 Dec 2026): billing type, payments, and flags for them
ALTER TABLE "Job" ADD COLUMN "billing" TEXT;
ALTER TABLE "Job" ADD COLUMN "afterBillPrompted" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "JobPayment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "jobId" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "dueDate" DATETIME,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "JobPayment_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "JobPayment_jobId_idx" ON "JobPayment"("jobId");
ALTER TABLE "FinanceFlag" ADD COLUMN "jobId" INTEGER REFERENCES "Job" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FinanceFlag" ADD COLUMN "jobPaymentId" INTEGER REFERENCES "JobPayment" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE UNIQUE INDEX "FinanceFlag_jobPaymentId_key" ON "FinanceFlag"("jobPaymentId");
CREATE INDEX "FinanceFlag_jobId_idx" ON "FinanceFlag"("jobId");
