-- Apps space wave 2: a log of every action taken in PSG's apps from the Hub (13 Dec 2026)
CREATE TABLE "AppActionLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "app" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "text" TEXT,
    "values" TEXT,
    "ok" BOOLEAN NOT NULL,
    "status" INTEGER,
    "message" TEXT,
    "error" TEXT,
    "requestId" TEXT NOT NULL,
    "byId" INTEGER,
    "byName" TEXT NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AppActionLog_at_idx" ON "AppActionLog"("at");
CREATE INDEX "AppActionLog_app_target_idx" ON "AppActionLog"("app", "target");
