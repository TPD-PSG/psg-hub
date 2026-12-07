-- CreateTable
CREATE TABLE "CrewPlan" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'quote',
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "productionId" INTEGER,
    "hireId" INTEGER,
    "jobId" INTEGER,
    "venueId" INTEGER,
    "venueText" TEXT,
    "entityId" INTEGER,
    "pmId" INTEGER,
    "content" TEXT NOT NULL DEFAULT '{}',
    "quoted" REAL,
    "startedFrom" TEXT,
    "notes" TEXT,
    "wear" TEXT,
    "createdById" INTEGER,
    "updatedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewPlan_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPlan_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPlan_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPlan_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPlan_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPlan_pmId_fkey" FOREIGN KEY ("pmId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPlan_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPlan_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CrewPlan_productionId_idx" ON "CrewPlan"("productionId");

-- CreateIndex
CREATE INDEX "CrewPlan_hireId_idx" ON "CrewPlan"("hireId");

-- CreateIndex
CREATE INDEX "CrewPlan_isTemplate_updatedAt_idx" ON "CrewPlan"("isTemplate", "updatedAt");

