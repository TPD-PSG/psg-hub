-- CreateTable
CREATE TABLE "HsShowPack" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "companyId" INTEGER NOT NULL,
    "consultant" TEXT,
    "competentUserId" INTEGER,
    "competentName" TEXT,
    "competentQual" TEXT,
    "writtenById" INTEGER,
    "writtenName" TEXT,
    "writtenAt" DATETIME,
    "reviewedById" INTEGER,
    "reviewedName" TEXT,
    "reviewedAt" DATETIME,
    "reviewNote" TEXT,
    "counterById" INTEGER,
    "counterName" TEXT,
    "counterSignature" TEXT,
    "counterAt" DATETIME,
    "highAgreed" BOOLEAN NOT NULL DEFAULT false,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HsShowPack_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HsShowPack_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "HsCompany" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_HsRiskAssessment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "companyId" INTEGER NOT NULL,
    "ref" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "reviewDue" DATETIME,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "description" TEXT,
    "affected" TEXT NOT NULL DEFAULT '{}',
    "ppe" TEXT,
    "links" TEXT,
    "assessedById" INTEGER,
    "assessedName" TEXT,
    "assessedPosition" TEXT,
    "assessedSignature" TEXT,
    "assessedAt" DATETIME,
    "counterById" INTEGER,
    "counterName" TEXT,
    "counterPosition" TEXT,
    "counterSignature" TEXT,
    "counterAt" DATETIME,
    "importedFrom" TEXT,
    "reviewReason" TEXT,
    "packId" INTEGER,
    "phase" TEXT,
    "library" BOOLEAN NOT NULL DEFAULT false,
    "libraryPhases" TEXT,
    "fromLibraryId" INTEGER,
    CONSTRAINT "HsRiskAssessment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "HsCompany" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HsRiskAssessment_packId_fkey" FOREIGN KEY ("packId") REFERENCES "HsShowPack" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_HsRiskAssessment" ("affected", "assessedAt", "assessedById", "assessedName", "assessedPosition", "assessedSignature", "companyId", "counterAt", "counterById", "counterName", "counterPosition", "counterSignature", "createdAt", "createdById", "description", "id", "importedFrom", "links", "location", "ppe", "ref", "reviewDue", "reviewReason", "status", "title", "updatedAt") SELECT "affected", "assessedAt", "assessedById", "assessedName", "assessedPosition", "assessedSignature", "companyId", "counterAt", "counterById", "counterName", "counterPosition", "counterSignature", "createdAt", "createdById", "description", "id", "importedFrom", "links", "location", "ppe", "ref", "reviewDue", "reviewReason", "status", "title", "updatedAt" FROM "HsRiskAssessment";
DROP TABLE "HsRiskAssessment";
ALTER TABLE "new_HsRiskAssessment" RENAME TO "HsRiskAssessment";
CREATE UNIQUE INDEX "HsRiskAssessment_ref_key" ON "HsRiskAssessment"("ref");
CREATE INDEX "HsRiskAssessment_companyId_status_idx" ON "HsRiskAssessment"("companyId", "status");
CREATE INDEX "HsRiskAssessment_packId_idx" ON "HsRiskAssessment"("packId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "HsShowPack_productionId_key" ON "HsShowPack"("productionId");


-- Group H&S stage 7: the library of show risk assessments starts with the activities on the mock-up,
-- each To write (who writes them is still to decide). PSG's company holds them.
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 01.01','Access and egress','to_write',true,'All','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 01.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 02.01','Working at height','to_write',true,'Get-in, get-out','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 02.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 03.01','Flying and counterweight','to_write',true,'Get-in, tech, show','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 03.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 04.01','Stage machinery and revolves','to_write',true,'Tech, show','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 04.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 05.01','Haze, smoke and pyrotechnics','to_write',true,'Tech, show','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 05.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 06.01','Heels, choreography and lifts','to_write',true,'Rehearsal, show','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 06.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 07.01','Quick changes in the dark','to_write',true,'Show','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 07.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 08.01','Live electrical and LX','to_write',true,'All','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 08.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 09.01','Fatigue and working hours','to_write',true,'Get-in, tech','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 09.01');
INSERT INTO "HsRiskAssessment" ("companyId","ref","title","status","library","libraryPhases","affected","createdAt","updatedAt") SELECT "id",'LIB 10.01','Loading trucks','to_write',true,'Get-in, get-out','{}',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM "HsCompany" WHERE "code"='PSG' AND NOT EXISTS (SELECT 1 FROM "HsRiskAssessment" WHERE "ref"='LIB 10.01');
