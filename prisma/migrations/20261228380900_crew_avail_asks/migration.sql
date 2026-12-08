-- Availability checks from a crew booking (8 Dec 2026)
CREATE TABLE "CrewAvailAsk" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "planId" INTEGER NOT NULL,
    "roleId" TEXT NOT NULL,
    "crewId" INTEGER NOT NULL,
    "dayIds" TEXT NOT NULL DEFAULT '[]',
    "freeDayIds" TEXT,
    "note" TEXT,
    "token" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentById" INTEGER,
    "answeredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrewAvailAsk_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CrewPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CrewAvailAsk_crewId_fkey" FOREIGN KEY ("crewId") REFERENCES "Crew" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CrewAvailAsk_token_key" ON "CrewAvailAsk"("token");
CREATE INDEX "CrewAvailAsk_crewId_idx" ON "CrewAvailAsk"("crewId");
CREATE UNIQUE INDEX "CrewAvailAsk_planId_roleId_crewId_key" ON "CrewAvailAsk"("planId", "roleId", "crewId");
