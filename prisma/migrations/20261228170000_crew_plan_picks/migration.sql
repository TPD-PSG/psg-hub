-- CreateTable
CREATE TABLE "CrewPlanPick" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "planId" INTEGER NOT NULL,
    "roleId" TEXT NOT NULL,
    "crewId" INTEGER,
    "userId" INTEGER,
    "dayIds" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'quote',
    "hotel" TEXT NOT NULL DEFAULT 'none',
    "hotelNote" TEXT,
    "token" TEXT NOT NULL,
    "toldAt" DATETIME,
    "answer" TEXT,
    "answeredAt" DATETIME,
    "reply" TEXT,
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CrewPlanPick_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CrewPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPlanPick_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPlanPick_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPlanPick_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CrewPlanMessage" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "planId" INTEGER NOT NULL,
    "pickId" INTEGER,
    "kind" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "toText" TEXT,
    "subject" TEXT NOT NULL,
    "byId" INTEGER,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrewPlanMessage_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CrewPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewPlanMessage_pickId_fkey" FOREIGN KEY ("pickId") REFERENCES "CrewPlanPick" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "CrewPlanMessage_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "CrewPlanPick_token_key" ON "CrewPlanPick"("token");

-- CreateIndex
CREATE INDEX "CrewPlanPick_planId_idx" ON "CrewPlanPick"("planId");

-- CreateIndex
CREATE INDEX "CrewPlanPick_crewId_idx" ON "CrewPlanPick"("crewId");

-- CreateIndex
CREATE INDEX "CrewPlanPick_userId_idx" ON "CrewPlanPick"("userId");

-- CreateIndex
CREATE INDEX "CrewPlanMessage_planId_sentAt_idx" ON "CrewPlanMessage"("planId", "sentAt");

