-- CreateTable
CREATE TABLE "StatementSent" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "clientId" INTEGER NOT NULL,
    "mode" TEXT NOT NULL,
    "periodStart" DATETIME,
    "periodEnd" DATETIME,
    "balance" REAL NOT NULL,
    "sentTo" TEXT NOT NULL,
    "byId" INTEGER,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StatementSent_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StatementSent_byId_fkey" FOREIGN KEY ("byId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "StatementSent_clientId_at_idx" ON "StatementSent"("clientId", "at");

