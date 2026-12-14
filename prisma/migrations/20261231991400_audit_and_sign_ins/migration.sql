-- Audit log and sign-in activity (14 Dec 2026)
CREATE TABLE "AuditEntry" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "byId" INTEGER,
    "byName" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" INTEGER,
    "label" TEXT NOT NULL,
    "detail" TEXT,
    "productionId" INTEGER
);
CREATE INDEX "AuditEntry_at_idx" ON "AuditEntry"("at");
CREATE INDEX "AuditEntry_area_at_idx" ON "AuditEntry"("area", "at");
CREATE INDEX "AuditEntry_targetType_targetId_idx" ON "AuditEntry"("targetType", "targetId");
CREATE INDEX "AuditEntry_productionId_idx" ON "AuditEntry"("productionId");

CREATE TABLE "UserSignIn" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "why" TEXT,
    "ip" TEXT,
    "device" TEXT
);
CREATE INDEX "UserSignIn_userId_at_idx" ON "UserSignIn"("userId", "at");
CREATE INDEX "UserSignIn_at_idx" ON "UserSignIn"("at");
