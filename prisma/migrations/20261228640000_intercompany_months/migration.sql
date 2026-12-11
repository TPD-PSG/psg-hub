-- Inter-company charges stage 2 (11 Dec 2026): each month's charges and their lines
CREATE TABLE "IcMonth" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "month" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "draftedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "draftedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX "IcMonth_month_key" ON "IcMonth"("month");

CREATE TABLE "IcLine" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "monthId" INTEGER NOT NULL,
    "ruleId" INTEGER,
    "kind" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "detail" TEXT,
    "base" REAL,
    "percent" REAL,
    "net" REAL NOT NULL,
    "vatRate" REAL NOT NULL DEFAULT 20,
    "vat" REAL NOT NULL DEFAULT 0,
    "salesNominal" TEXT,
    "purchaseNominal" TEXT,
    "source" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "sourceId" INTEGER,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IcLine_monthId_fkey" FOREIGN KEY ("monthId") REFERENCES "IcMonth" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "IcLine_monthId_sourceKey_key" ON "IcLine"("monthId", "sourceKey");
CREATE INDEX "IcLine_ruleId_idx" ON "IcLine"("ruleId");
