-- TWS is its own Sage 50 company (13 Dec 2026): a nominal list per Sage company, each company's book,
-- and suppliers' and clients' codes in TWS's Sage.
CREATE TABLE "new_NominalCode" (
    "book" TEXT NOT NULL DEFAULT 'psg',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" DATETIME NOT NULL,
    PRIMARY KEY ("book", "code")
);
INSERT INTO "new_NominalCode" ("book", "code", "name", "active", "updatedAt") SELECT 'psg', "code", "name", "active", "updatedAt" FROM "NominalCode";
DROP TABLE "NominalCode";
ALTER TABLE "new_NominalCode" RENAME TO "NominalCode";

ALTER TABLE "Entity" ADD COLUMN "sageBook" TEXT NOT NULL DEFAULT 'psg';
-- The Workshop Stoke (the workshop space) keeps its books in TWS's Sage
UPDATE "Entity" SET "sageBook" = 'tws' WHERE "hasSpace" = true AND "spaceKind" = 'workshop';

ALTER TABLE "Supplier" ADD COLUMN "twsAccountRef" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "twsDefaultNominal" TEXT;
ALTER TABLE "Client" ADD COLUMN "twsAccountRef" TEXT;

-- Each Sage export file is for one Sage company
ALTER TABLE "SageExport" ADD COLUMN "book" TEXT NOT NULL DEFAULT 'psg';
