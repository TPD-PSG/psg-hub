-- Production riders (14 Dec 2026): a show's technical rider, one per production.
CREATE TABLE "ProductionRider" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'TECHNICAL RIDER',
    "tourLabel" TEXT,
    "sections" TEXT NOT NULL DEFAULT '[]',
    "company" TEXT NOT NULL DEFAULT '[]',
    "running" TEXT NOT NULL DEFAULT '[]',
    "crewCalls" TEXT NOT NULL DEFAULT '[]',
    "power" TEXT NOT NULL DEFAULT '[]',
    "contactKeys" TEXT NOT NULL DEFAULT '[]',
    "notesPage" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "sentAt" DATETIME,
    "changedAt" DATETIME,
    "updatedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductionRider_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ProductionRider_productionId_key" ON "ProductionRider"("productionId");
