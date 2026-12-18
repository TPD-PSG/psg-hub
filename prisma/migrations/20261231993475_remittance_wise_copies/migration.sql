-- 18 Dec 2026 (Toby): keep a copy of each remittance sent and each Wise file made, on the payment run
CREATE TABLE "RemittanceCopy" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "runId" INTEGER NOT NULL,
    "groupKey" TEXT NOT NULL,
    "party" TEXT NOT NULL,
    "sentTo" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileKey" TEXT,
    "fileData" TEXT,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "sentById" INTEGER,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RemittanceCopy_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PaymentRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RemittanceCopy_runId_idx" ON "RemittanceCopy"("runId");
CREATE TABLE "WiseFileCopy" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "runId" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileKey" TEXT,
    "fileData" TEXT,
    "payments" INTEGER NOT NULL,
    "total" REAL NOT NULL,
    "madeById" INTEGER,
    "madeAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WiseFileCopy_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PaymentRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "WiseFileCopy_runId_idx" ON "WiseFileCopy"("runId");
