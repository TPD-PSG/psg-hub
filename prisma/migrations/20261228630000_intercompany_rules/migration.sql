-- Inter-company charges stage 1 (11 Dec 2026): the rules, their dated changes and the settings
CREATE TABLE "IcRule" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "detail" TEXT,
    "from" TEXT NOT NULL DEFAULT 'PSG',
    "amount" REAL,
    "percent" REAL,
    "supplierId" INTEGER,
    "matchText" TEXT,
    "brandId" INTEGER,
    "vatRate" REAL NOT NULL DEFAULT 20,
    "salesNominal" TEXT,
    "purchaseNominal" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "IcRule_archived_kind_idx" ON "IcRule"("archived", "kind");

CREATE TABLE "IcRuleChange" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "ruleId" INTEGER,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "byId" INTEGER,
    "byName" TEXT,
    "text" TEXT NOT NULL,
    CONSTRAINT "IcRuleChange_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "IcRule" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "IcRuleChange_ruleId_at_idx" ON "IcRuleChange"("ruleId", "at");

CREATE TABLE "IcSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY DEFAULT 1,
    "psgEntityId" INTEGER,
    "twsEntityId" INTEGER,
    "psgApprovers" TEXT NOT NULL DEFAULT '[]',
    "twsApprovers" TEXT NOT NULL DEFAULT '[]',
    "financeUserId" INTEGER,
    "payByDays" INTEGER NOT NULL DEFAULT 30,
    "noCompanyIsPsg" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" DATETIME NOT NULL
);
