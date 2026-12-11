-- CreateTable
CREATE TABLE "ProductionSchedule" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productionId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "venue" TEXT,
    "managerName" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "headerNotes" TEXT,
    "columns" TEXT NOT NULL DEFAULT '[]',
    "sentAt" DATETIME,
    "changedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductionSchedule_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductionScheduleDay" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "scheduleId" INTEGER NOT NULL,
    "date" DATETIME NOT NULL,
    "noCalls" BOOLEAN NOT NULL DEFAULT false,
    "label" TEXT,
    "rows" TEXT NOT NULL DEFAULT '[]',
    "extra" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductionScheduleDay_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "ProductionSchedule" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductionScheduleSend" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "scheduleId" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "sentByName" TEXT,
    "recipients" TEXT NOT NULL,
    "failed" TEXT,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductionScheduleSend_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "ProductionSchedule" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ProductionSchedule_productionId_idx" ON "ProductionSchedule"("productionId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionScheduleDay_scheduleId_date_key" ON "ProductionScheduleDay"("scheduleId", "date");

-- CreateIndex
CREATE INDEX "ProductionScheduleSend_scheduleId_sentAt_idx" ON "ProductionScheduleSend"("scheduleId", "sentAt");

