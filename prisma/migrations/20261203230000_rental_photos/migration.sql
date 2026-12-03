-- CreateTable
CREATE TABLE "RentalPhoto" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "unitId" INTEGER NOT NULL,
    "hireId" INTEGER,
    "hireUnitId" INTEGER,
    "repairId" INTEGER,
    "caption" TEXT,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" TEXT NOT NULL DEFAULT '',
    "fileKey" TEXT,
    "takenById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RentalPhoto_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "RentalUnit" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalPhoto_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalPhoto_hireUnitId_fkey" FOREIGN KEY ("hireUnitId") REFERENCES "RentalHireUnit" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalPhoto_repairId_fkey" FOREIGN KEY ("repairId") REFERENCES "RentalRepair" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "RentalPhoto_takenById_fkey" FOREIGN KEY ("takenById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "RentalPhoto_unitId_idx" ON "RentalPhoto"("unitId");

-- CreateIndex
CREATE INDEX "RentalPhoto_hireId_idx" ON "RentalPhoto"("hireId");

-- CreateIndex
CREATE INDEX "RentalPhoto_repairId_idx" ON "RentalPhoto"("repairId");

