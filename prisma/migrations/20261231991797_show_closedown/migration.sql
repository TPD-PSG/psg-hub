-- Close-down and debrief: lessons, crew and supplier ratings, close-down checklist (14 Dec 2026)
-- AlterTable
ALTER TABLE "Production" ADD COLUMN "closeDownChecklist" TEXT;

-- CreateTable
CREATE TABLE "ShowLesson" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "fix" TEXT,
    "authorId" INTEGER,
    "authorName" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShowLesson_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ShowCrewRating" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "crewId" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "rebook" TEXT NOT NULL,
    "note" TEXT,
    "byUserId" INTEGER NOT NULL,
    "byName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ShowCrewRating_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ShowCrewRating_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SupplierRating" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "supplierId" INTEGER NOT NULL,
    "productionId" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "note" TEXT,
    "byUserId" INTEGER NOT NULL,
    "byName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SupplierRating_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SupplierRating_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ShowLesson_productionId_idx" ON "ShowLesson"("productionId");

-- CreateIndex
CREATE INDEX "ShowCrewRating_crewId_idx" ON "ShowCrewRating"("crewId");

-- CreateIndex
CREATE UNIQUE INDEX "ShowCrewRating_productionId_crewId_byUserId_key" ON "ShowCrewRating"("productionId", "crewId", "byUserId");

-- CreateIndex
CREATE INDEX "SupplierRating_supplierId_idx" ON "SupplierRating"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "SupplierRating_supplierId_productionId_byUserId_key" ON "SupplierRating"("supplierId", "productionId", "byUserId");

