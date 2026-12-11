-- Inter-company charges stage 4 (11 Dec 2026): approvals on a month, and its dated steps
ALTER TABLE "IcMonth" ADD COLUMN "psgApprovedById" INTEGER;
ALTER TABLE "IcMonth" ADD COLUMN "psgApprovedBy" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "psgApprovedAt" DATETIME;
ALTER TABLE "IcMonth" ADD COLUMN "twsApprovedById" INTEGER;
ALTER TABLE "IcMonth" ADD COLUMN "twsApprovedBy" TEXT;
ALTER TABLE "IcMonth" ADD COLUMN "twsApprovedAt" DATETIME;
ALTER TABLE "IcMonth" ADD COLUMN "approvedAt" DATETIME;
ALTER TABLE "IcMonth" ADD COLUMN "dueDate" DATETIME;

CREATE TABLE "IcEvent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "monthId" INTEGER NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "byId" INTEGER,
    "byName" TEXT,
    "text" TEXT NOT NULL,
    CONSTRAINT "IcEvent_monthId_fkey" FOREIGN KEY ("monthId") REFERENCES "IcMonth" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "IcEvent_monthId_at_idx" ON "IcEvent"("monthId", "at");
