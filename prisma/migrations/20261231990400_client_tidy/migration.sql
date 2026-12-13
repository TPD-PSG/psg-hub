-- Tidying clients (13 Dec 2026): when a client was checked against Companies House (or marked as not on
-- it), and look-alike pairs someone said are different companies.
ALTER TABLE "Client" ADD COLUMN "chCheckedAt" DATETIME;
CREATE TABLE "ClientNotDuplicate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "aId" INTEGER NOT NULL,
    "bId" INTEGER NOT NULL,
    "byId" INTEGER,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "ClientNotDuplicate_aId_bId_key" ON "ClientNotDuplicate"("aId", "bId");
