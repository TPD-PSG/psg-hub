-- 19 Dec 2026 (Toby): keep a copy of everything the Hub sends out with a document attached
CREATE TABLE "SentDocument" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kind" TEXT NOT NULL,
    "refs" TEXT NOT NULL DEFAULT '',
    "subject" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "sentTo" TEXT NOT NULL,
    "cc" TEXT,
    "fromAddr" TEXT,
    "byId" INTEGER,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SentDocument_sentAt_idx" ON "SentDocument"("sentAt");
CREATE INDEX "SentDocument_kind_sentAt_idx" ON "SentDocument"("kind", "sentAt");
CREATE TABLE "SentAttachment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "docId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "fileKey" TEXT,
    "fileData" TEXT,
    CONSTRAINT "SentAttachment_docId_fkey" FOREIGN KEY ("docId") REFERENCES "SentDocument" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SentAttachment_docId_idx" ON "SentAttachment"("docId");
