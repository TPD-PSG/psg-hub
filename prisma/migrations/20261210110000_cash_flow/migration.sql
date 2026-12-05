-- Cash flow and money owed (5 Dec 2026)
ALTER TABLE "CompanyInvoice" ADD COLUMN "entityId" INTEGER REFERENCES "Entity" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CompanyInvoice" ADD COLUMN "paidAt" DATETIME;
CREATE INDEX "CompanyInvoice_type_status_idx" ON "CompanyInvoice"("type", "status");

CREATE TABLE "MoneyChase" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'note',
    "text" TEXT NOT NULL,
    "emailedTo" TEXT,
    "byId" INTEGER,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MoneyChase_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "MoneyChase_key_at_idx" ON "MoneyChase"("key", "at");

CREATE TABLE "BankBalance" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "amount" REAL NOT NULL,
    "asOf" DATETIME NOT NULL,
    "notes" TEXT,
    "setById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankBalance_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BankBalance_setById_fkey" FOREIGN KEY ("setById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "BankBalance_entityId_asOf_idx" ON "BankBalance"("entityId", "asOf");

CREATE TABLE "CashFlowItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "entityId" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'out',
    "amount" REAL NOT NULL,
    "every" TEXT NOT NULL DEFAULT 'month',
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CashFlowItem_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CashFlowItem_entityId_idx" ON "CashFlowItem"("entityId");
