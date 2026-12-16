-- AlterTable
ALTER TABLE "DevIdea" ADD COLUMN "aiNote" TEXT;

-- CreateTable
CREATE TABLE "DevClaudeRun" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "scope" TEXT NOT NULL,
    "appId" INTEGER,
    "ideaId" INTEGER,
    "question" TEXT NOT NULL,
    "answer" TEXT,
    "suggestions" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'open',
    "error" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costPence" INTEGER NOT NULL DEFAULT 0,
    "userId" INTEGER,
    "userName" TEXT,
    "decidedBy" TEXT,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DevClaudeRun_appId_fkey" FOREIGN KEY ("appId") REFERENCES "DevApp" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "DevClaudeRun_appId_createdAt_idx" ON "DevClaudeRun"("appId", "createdAt");

-- CreateIndex
CREATE INDEX "DevClaudeRun_createdAt_idx" ON "DevClaudeRun"("createdAt");

