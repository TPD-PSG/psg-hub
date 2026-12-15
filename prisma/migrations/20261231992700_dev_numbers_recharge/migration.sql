
-- CreateTable
CREATE TABLE "DevAppNumber" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "appId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "signups" INTEGER,
    "activeUsers" INTEGER,
    "paying" INTEGER,
    "cancellations" INTEGER,
    "revenue" REAL,
    "note" TEXT,
    "updatedBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevAppNumber_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_IcMonth" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "month" TEXT NOT NULL,
    "partner" TEXT NOT NULL DEFAULT 'TWS',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "draftedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "draftedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "psgApprovedById" INTEGER,
    "psgApprovedBy" TEXT,
    "psgApprovedAt" DATETIME,
    "twsApprovedById" INTEGER,
    "twsApprovedBy" TEXT,
    "twsApprovedAt" DATETIME,
    "approvedAt" DATETIME,
    "dueDate" DATETIME,
    "sentAt" DATETIME,
    "sentBy" TEXT,
    "taskId" INTEGER,
    "psgSalesNo" TEXT,
    "twsPurchaseNo" TEXT,
    "twsSalesNo" TEXT,
    "psgPurchaseNo" TEXT,
    "contraRef" TEXT,
    "invoicedAt" DATETIME,
    "invoicedBy" TEXT,
    "paidAt" DATETIME,
    "paidBy" TEXT,
    "paidNote" TEXT,
    "lateToldAt" DATETIME
);
INSERT INTO "new_IcMonth" ("approvedAt", "contraRef", "createdAt", "draftedAt", "draftedBy", "dueDate", "id", "invoicedAt", "invoicedBy", "lateToldAt", "month", "paidAt", "paidBy", "paidNote", "psgApprovedAt", "psgApprovedBy", "psgApprovedById", "psgPurchaseNo", "psgSalesNo", "sentAt", "sentBy", "status", "taskId", "twsApprovedAt", "twsApprovedBy", "twsApprovedById", "twsPurchaseNo", "twsSalesNo", "updatedAt") SELECT "approvedAt", "contraRef", "createdAt", "draftedAt", "draftedBy", "dueDate", "id", "invoicedAt", "invoicedBy", "lateToldAt", "month", "paidAt", "paidBy", "paidNote", "psgApprovedAt", "psgApprovedBy", "psgApprovedById", "psgPurchaseNo", "psgSalesNo", "sentAt", "sentBy", "status", "taskId", "twsApprovedAt", "twsApprovedBy", "twsApprovedById", "twsPurchaseNo", "twsSalesNo", "updatedAt" FROM "IcMonth";
DROP TABLE "IcMonth";
ALTER TABLE "new_IcMonth" RENAME TO "IcMonth";
CREATE UNIQUE INDEX "IcMonth_month_partner_key" ON "IcMonth"("month", "partner");
CREATE TABLE "new_IcRule" (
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
    "partner" TEXT NOT NULL DEFAULT 'TWS',
    "appKey" TEXT,
    "vatRate" REAL NOT NULL DEFAULT 20,
    "salesNominal" TEXT,
    "purchaseNominal" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_IcRule" ("amount", "archived", "brandId", "createdAt", "detail", "from", "id", "kind", "matchText", "name", "percent", "purchaseNominal", "salesNominal", "sortOrder", "supplierId", "updatedAt", "vatRate") SELECT "amount", "archived", "brandId", "createdAt", "detail", "from", "id", "kind", "matchText", "name", "percent", "purchaseNominal", "salesNominal", "sortOrder", "supplierId", "updatedAt", "vatRate" FROM "IcRule";
DROP TABLE "IcRule";
ALTER TABLE "new_IcRule" RENAME TO "IcRule";
CREATE INDEX "IcRule_archived_kind_idx" ON "IcRule"("archived", "kind");
CREATE TABLE "new_IcSettings" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "psgEntityId" INTEGER,
    "twsEntityId" INTEGER,
    "psgApprovers" TEXT NOT NULL DEFAULT '[]',
    "twsApprovers" TEXT NOT NULL DEFAULT '[]',
    "financeUserId" INTEGER,
    "payByDays" INTEGER NOT NULL DEFAULT 30,
    "noCompanyIsPsg" BOOLEAN NOT NULL DEFAULT true,
    "tknEntityId" INTEGER,
    "tknApprovers" TEXT NOT NULL DEFAULT '[]',
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_IcSettings" ("financeUserId", "id", "noCompanyIsPsg", "payByDays", "psgApprovers", "psgEntityId", "twsApprovers", "twsEntityId", "updatedAt") SELECT "financeUserId", "id", "noCompanyIsPsg", "payByDays", "psgApprovers", "psgEntityId", "twsApprovers", "twsEntityId", "updatedAt" FROM "IcSettings";
DROP TABLE "IcSettings";
ALTER TABLE "new_IcSettings" RENAME TO "IcSettings";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "DevAppNumber_appId_month_key" ON "DevAppNumber"("appId", "month");


-- Data (hand-written, Apps development stage 7): Ticketnest's build weeks are charged by PSG to Ticketnest Ltd.
-- The rule starts with no weekly rate (Toby types it in once Ticketnest Ltd is registered), so nothing is charged yet.
INSERT INTO "IcRule" ("kind", "name", "detail", "from", "partner", "appKey", "vatRate", "sortOrder", "archived", "createdAt", "updatedAt")
  SELECT 'dev', 'Ticketnest build time', 'Weeks planned on the Apps dev schedule', 'PSG', 'TKN', 'ticketnest', 20,
    COALESCE((SELECT MAX("sortOrder") FROM "IcRule"), 0) + 1, false,
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  WHERE EXISTS (SELECT 1 FROM "DevApp" WHERE "key" = 'ticketnest')
    AND NOT EXISTS (SELECT 1 FROM "IcRule" WHERE "kind" = 'dev' AND "appKey" = 'ticketnest');
INSERT INTO "IcRuleChange" ("ruleId", "at", "byName", "text")
  SELECT r."id", strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'PSG Hub', 'Added: Ticketnest build weeks, charged to Ticketnest Ltd once the weekly rate is set'
  FROM "IcRule" r
  WHERE r."kind" = 'dev' AND r."appKey" = 'ticketnest'
    AND NOT EXISTS (SELECT 1 FROM "IcRuleChange" c WHERE c."ruleId" = r."id");
