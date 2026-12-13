-- Apps space: a log of every "New account" attempt in PSG's apps (13 Dec 2026)
CREATE TABLE "AppAccountLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "app" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "status" INTEGER,
    "accountId" TEXT,
    "error" TEXT,
    "requestId" TEXT NOT NULL,
    "byId" INTEGER,
    "byName" TEXT NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AppAccountLog_at_idx" ON "AppAccountLog"("at");
CREATE INDEX "AppAccountLog_app_at_idx" ON "AppAccountLog"("app", "at");
