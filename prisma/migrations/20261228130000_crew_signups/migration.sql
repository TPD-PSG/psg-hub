-- AlterTable
ALTER TABLE "Crew" ADD COLUMN "detailsToken" TEXT;
ALTER TABLE "Crew" ADD COLUMN "detailsUntil" DATETIME;

-- CreateTable
CREATE TABLE "CrewSignup" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "discipline" TEXT NOT NULL,
    "skills" TEXT NOT NULL DEFAULT '[]',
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

-- CreateIndex
CREATE UNIQUE INDEX "CrewSignup_token_key" ON "CrewSignup"("token");

-- CreateIndex
CREATE UNIQUE INDEX "CrewSignup_crewId_key" ON "CrewSignup"("crewId");

-- CreateIndex
CREATE INDEX "CrewSignup_status_confirmedAt_idx" ON "CrewSignup"("status", "confirmedAt");

-- CreateIndex
CREATE INDEX "CrewSignup_email_idx" ON "CrewSignup"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Crew_detailsToken_key" ON "Crew"("detailsToken");

