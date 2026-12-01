-- Packaging lines (2 Dec 2026): a piece's packaging becomes lines of material, quantity and unit.
-- CreateTable
CREATE TABLE "PackagingLine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "packageId" INTEGER NOT NULL,
    "material" TEXT NOT NULL,
    "quantity" REAL NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT 'each',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "PackagingLine_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "PiecePackage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "PackagingLine_packageId_idx" ON "PackagingLine"("packageId");

-- Keep what's been entered already: its packaging type becomes a line
INSERT INTO "PackagingLine" ("packageId", "material", "quantity", "unit")
SELECT "id",
  CASE "packaging" WHEN 'wrapped' THEN 'plastic_wrap' WHEN 'soft_cover' THEN 'truck_blankets' WHEN 'stillage' THEN 'other' WHEN 'loose' THEN 'other' ELSE "packaging" END,
  "quantity", 'each'
FROM "PiecePackage" WHERE "packaging" IS NOT NULL;

-- DropColumns
ALTER TABLE "PiecePackage" DROP COLUMN "packaging";
ALTER TABLE "PiecePackage" DROP COLUMN "quantity";
ALTER TABLE "PiecePackage" DROP COLUMN "unit";
