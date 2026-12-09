-- Venue fit check part 1: what a show needs from a venue
CREATE TABLE "ProductionFitNeeds" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "stageWidthMm" INTEGER,
    "stageDepthMm" INTEGER,
    "prosWidthMm" INTEGER,
    "prosHeightMm" INTEGER,
    "wingEachSideMm" INTEGER,
    "gridHeightMm" INTEGER,
    "flyBars" INTEGER,
    "flyBarLengthMm" INTEGER,
    "flyBarLoadKg" INTEGER,
    "pieceWidthMm" INTEGER,
    "pieceHeightMm" INTEGER,
    "trucks" INTEGER,
    "truckLengthMm" INTEGER,
    "truckHeightMm" INTEGER,
    "truckWeightKg" INTEGER,
    "notes" TEXT,
    "updatedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductionFitNeeds_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ProductionFitNeeds_productionId_key" ON "ProductionFitNeeds"("productionId");
