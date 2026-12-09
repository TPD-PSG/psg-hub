-- Phone apps stage 8 (9 Dec 2026): operator pre-use machine checks
ALTER TABLE "Machine" ADD COLUMN "useChecks" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Machine" ADD COLUMN "useCheckEvery" TEXT;

CREATE TABLE "MachineUseCheck" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "machineId" INTEGER NOT NULL,
    "userId" INTEGER,
    "name" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "failed" TEXT NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MachineUseCheck_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "MachineUseCheck_machineId_createdAt_idx" ON "MachineUseCheck"("machineId", "createdAt");
