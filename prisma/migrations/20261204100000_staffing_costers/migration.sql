-- CreateTable
CREATE TABLE "StaffingCoster" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "route" TEXT,
    "sentAt" DATETIME,
    "sentToName" TEXT,
    "sentToEmail" TEXT,
    "approverId" INTEGER,
    "token" TEXT,
    "sentContent" TEXT,
    "decidedAt" DATETIME,
    "decidedBy" TEXT,
    "decisionNote" TEXT,
    "signedTotal" REAL,
    "budgetLines" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StaffingCoster_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StaffingCoster_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "StaffingCoster_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffingCoster_token_key" ON "StaffingCoster"("token");

-- CreateIndex
CREATE INDEX "StaffingCoster_productionId_idx" ON "StaffingCoster"("productionId");

