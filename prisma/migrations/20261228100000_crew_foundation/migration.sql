-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Crew" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "discipline" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "company" TEXT,
    "isFreelance" BOOLEAN NOT NULL DEFAULT true,
    "insuranceProvider" TEXT,
    "insurancePolicyNo" TEXT,
    "insuranceExpiry" DATETIME,
    "insuranceCoverType" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "workerType" TEXT NOT NULL DEFAULT 'freelancer',
    "worksFor" TEXT NOT NULL DEFAULT 'psg',
    "userId" INTEGER,
    CONSTRAINT "Crew_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Crew" ("company", "createdAt", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "isFreelance", "name", "notes", "phone", "updatedAt") SELECT "company", "createdAt", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "isFreelance", "name", "notes", "phone", "updatedAt" FROM "Crew";
DROP TABLE "Crew";
ALTER TABLE "new_Crew" RENAME TO "Crew";
CREATE UNIQUE INDEX "Crew_userId_key" ON "Crew"("userId");
CREATE TABLE "new_StaffProfile" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "photoKey" TEXT,
    "photoData" TEXT,
    "photoMime" TEXT,
    "primaryDiscipline" TEXT,
    "secondaryDiscipline" TEXT,
    "tertiaryDiscipline" TEXT,
    "experience" TEXT,
    "dayRate" REAL,
    "weekRate" REAL,
    "monthRate" REAL,
    "notes" TEXT,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "invitedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "crewId" INTEGER,
    CONSTRAINT "StaffProfile_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StaffProfile_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_StaffProfile" ("archived", "createdAt", "dayRate", "email", "entityId", "experience", "id", "invitedAt", "monthRate", "name", "notes", "phone", "photoData", "photoKey", "photoMime", "primaryDiscipline", "secondaryDiscipline", "tertiaryDiscipline", "updatedAt", "weekRate") SELECT "archived", "createdAt", "dayRate", "email", "entityId", "experience", "id", "invitedAt", "monthRate", "name", "notes", "phone", "photoData", "photoKey", "photoMime", "primaryDiscipline", "secondaryDiscipline", "tertiaryDiscipline", "updatedAt", "weekRate" FROM "StaffProfile";
DROP TABLE "StaffProfile";
ALTER TABLE "new_StaffProfile" RENAME TO "StaffProfile";
CREATE INDEX "StaffProfile_entityId_idx" ON "StaffProfile"("entityId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;


-- Replacing TeamTrack, stage 0 (Toby, 7 Dec 2026): everyone ticked "Freelance" starts as a freelancer,
-- everyone else as crew.
UPDATE "Crew" SET "workerType" = CASE WHEN "isFreelance" THEN 'freelancer' ELSE 'crew' END;

-- The new Crew area goes to everyone who has Productions today, so nobody loses access to crew booking.
-- (Logins with no saved permissions get every section by default, Crew included, in lib/permissions.ts.)
UPDATE "User" SET "permissions" = json_set("permissions", '$.modules[#]', 'crew')
WHERE "role" = 'member' AND "permissions" IS NOT NULL AND json_valid("permissions")
  AND json_type("permissions", '$.modules') = 'array'
  AND EXISTS (SELECT 1 FROM json_each("User"."permissions", '$.modules') WHERE value = 'productions')
  AND NOT EXISTS (SELECT 1 FROM json_each("User"."permissions", '$.modules') WHERE value = 'crew');
