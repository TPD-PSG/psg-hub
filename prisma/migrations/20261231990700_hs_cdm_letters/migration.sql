-- CDM appointment letters (13 Dec 2026): one set per show's H&S pack. The other party signs on a link
-- (no login), then a PSG director countersigns. Wording from editable templates, one per kind.
CREATE TABLE "HsCdmLetter" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "packId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "partyName" TEXT NOT NULL,
    "partyContact" TEXT,
    "partyEmail" TEXT,
    "clientName" TEXT,
    "scope" TEXT,
    "startDate" DATETIME,
    "endDate" DATETIME,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "code" TEXT,
    "sentAt" DATETIME,
    "sentById" INTEGER,
    "emailed" BOOLEAN NOT NULL DEFAULT false,
    "partySignedName" TEXT,
    "partyPosition" TEXT,
    "partySignature" TEXT,
    "partySignedAt" DATETIME,
    "partySignedIp" TEXT,
    "psgById" INTEGER,
    "psgName" TEXT,
    "psgSignature" TEXT,
    "psgAt" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HsCdmLetter_packId_fkey" FOREIGN KEY ("packId") REFERENCES "HsShowPack" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "HsCdmLetter_code_key" ON "HsCdmLetter"("code");
CREATE INDEX "HsCdmLetter_packId_idx" ON "HsCdmLetter"("packId");
CREATE TABLE "HsCdmTemplate" (
    "kind" TEXT NOT NULL PRIMARY KEY,
    "body" TEXT NOT NULL,
    "updatedById" INTEGER,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
