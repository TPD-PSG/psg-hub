-- CreateTable
CREATE TABLE "SkillGroup" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0
);

-- CreateTable
CREATE TABLE "Skill" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "groupId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "Skill_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SkillGroup" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CrewSkillLevel" (
    "crewId" INTEGER NOT NULL,
    "skillId" INTEGER NOT NULL,
    "level" INTEGER NOT NULL,
    "updatedById" INTEGER,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("crewId", "skillId"),
    CONSTRAINT "CrewSkillLevel_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewSkillLevel_skillId_fkey" FOREIGN KEY ("skillId") REFERENCES "Skill" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewSkillLevel_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CrewSkillLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "crewId" INTEGER NOT NULL,
    "byId" INTEGER,
    "detail" TEXT NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrewSkillLog_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewSkillLog_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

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
    "teamtrackId" INTEGER,
    "skillNotes" TEXT,
    "selfGrades" TEXT NOT NULL DEFAULT '{}',
    "userId" INTEGER,
    "skills" TEXT NOT NULL DEFAULT '[]',
    "supplierId" INTEGER,
    "ir35Status" TEXT,
    "ir35ReviewedAt" DATETIME,
    "ir35Factors" TEXT NOT NULL DEFAULT '{}',
    "ir35Notes" TEXT,
    "ir35ById" INTEGER,
    "detailsToken" TEXT,
    "detailsUntil" DATETIME,
    CONSTRAINT "Crew_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Crew_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Crew_ir35ById_fkey" FOREIGN KEY ("ir35ById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Crew" ("company", "createdAt", "detailsToken", "detailsUntil", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "ir35ById", "ir35Factors", "ir35Notes", "ir35ReviewedAt", "ir35Status", "isFreelance", "name", "notes", "phone", "skills", "supplierId", "teamtrackId", "updatedAt", "userId", "workerType", "worksFor") SELECT "company", "createdAt", "detailsToken", "detailsUntil", "discipline", "email", "id", "insuranceCoverType", "insuranceExpiry", "insurancePolicyNo", "insuranceProvider", "ir35ById", "ir35Factors", "ir35Notes", "ir35ReviewedAt", "ir35Status", "isFreelance", "name", "notes", "phone", "skills", "supplierId", "teamtrackId", "updatedAt", "userId", "workerType", "worksFor" FROM "Crew";
DROP TABLE "Crew";
ALTER TABLE "new_Crew" RENAME TO "Crew";
CREATE UNIQUE INDEX "Crew_teamtrackId_key" ON "Crew"("teamtrackId");
CREATE UNIQUE INDEX "Crew_userId_key" ON "Crew"("userId");
CREATE UNIQUE INDEX "Crew_supplierId_key" ON "Crew"("supplierId");
CREATE UNIQUE INDEX "Crew_detailsToken_key" ON "Crew"("detailsToken");
CREATE TABLE "new_CrewSignup" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "discipline" TEXT NOT NULL,
    "skills" TEXT NOT NULL DEFAULT '[]',
    "selfGrades" TEXT NOT NULL DEFAULT '{}',
    "workerType" TEXT NOT NULL DEFAULT 'unsure',
    "worksFor" TEXT NOT NULL DEFAULT 'psg',
    "company" TEXT,
    "basedIn" TEXT,
    "message" TEXT,
    "token" TEXT NOT NULL,
    "confirmedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "ip" TEXT,
    "decidedById" INTEGER,
    "decidedAt" DATETIME,
    "crewId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrewSignup_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewSignup_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CrewSignup" ("basedIn", "company", "confirmedAt", "createdAt", "crewId", "decidedAt", "decidedById", "discipline", "email", "id", "ip", "message", "name", "phone", "skills", "status", "token", "workerType", "worksFor") SELECT "basedIn", "company", "confirmedAt", "createdAt", "crewId", "decidedAt", "decidedById", "discipline", "email", "id", "ip", "message", "name", "phone", "skills", "status", "token", "workerType", "worksFor" FROM "CrewSignup";
DROP TABLE "CrewSignup";
ALTER TABLE "new_CrewSignup" RENAME TO "CrewSignup";
CREATE UNIQUE INDEX "CrewSignup_token_key" ON "CrewSignup"("token");
CREATE UNIQUE INDEX "CrewSignup_crewId_key" ON "CrewSignup"("crewId");
CREATE INDEX "CrewSignup_status_confirmedAt_idx" ON "CrewSignup"("status", "confirmedAt");
CREATE INDEX "CrewSignup_email_idx" ON "CrewSignup"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "SkillGroup_name_key" ON "SkillGroup"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Skill_groupId_name_key" ON "Skill"("groupId", "name");

-- CreateIndex
CREATE INDEX "CrewSkillLevel_skillId_level_idx" ON "CrewSkillLevel"("skillId", "level");

-- CreateIndex
CREATE INDEX "CrewSkillLog_crewId_at_idx" ON "CrewSkillLog"("crewId", "at");


-- TeamTrack's "Crew" skill group, so every site starts with it (more groups are added in the Hub)
INSERT INTO "SkillGroup" ("name", "position") VALUES ('Crew', 0);
INSERT INTO "Skill" ("groupId", "name", "position")
SELECT g."id", v."name", v."position" FROM "SkillGroup" g,
  (SELECT 'Crew Chief' AS "name", 0 AS "position" UNION ALL SELECT 'General Crew', 1 UNION ALL SELECT 'Stage Crew', 2
   UNION ALL SELECT 'Sound Crew', 3 UNION ALL SELECT 'Lighting Crew', 4 UNION ALL SELECT 'Video Crew', 5 UNION ALL SELECT 'Followspot Operator', 6) v
WHERE g."name" = 'Crew';
