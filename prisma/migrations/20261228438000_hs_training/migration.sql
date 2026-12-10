-- Group H&S stage 4: training and tickets
CREATE TABLE "HsTicketType" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "kinds" TEXT NOT NULL DEFAULT '',
    "words" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "HsTicketType_name_key" ON "HsTicketType"("name");

CREATE TABLE "HsTicketNeed" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "typeId" INTEGER NOT NULL,
    "skillId" INTEGER,
    "companyId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HsTicketNeed_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "HsTicketType" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HsTicketNeed_typeId_idx" ON "HsTicketNeed"("typeId");
CREATE INDEX "HsTicketNeed_skillId_idx" ON "HsTicketNeed"("skillId");

CREATE TABLE "HsTicket" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "typeId" INTEGER NOT NULL,
    "userId" INTEGER,
    "staffProfileId" INTEGER,
    "title" TEXT,
    "number" TEXT,
    "issuedAt" DATETIME,
    "expiresAt" DATETIME,
    "addedById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HsTicket_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "HsTicketType" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HsTicket_userId_idx" ON "HsTicket"("userId");
CREATE INDEX "HsTicket_staffProfileId_idx" ON "HsTicket"("staffProfileId");
CREATE INDEX "HsTicket_expiresAt_idx" ON "HsTicket"("expiresAt");

-- The columns from the mock-up (board 5); H&S leads can rename, add or archive them
INSERT INTO "HsTicketType" ("name", "kinds", "words", "sortOrder") VALUES
  ('Manual handling', '', 'manual handling', 1),
  ('First aid', 'first_aid', 'first aid', 2),
  ('Fire marshal', 'fire', 'fire marshal, fire warden', 3),
  ('Working at height', '', 'working at height', 4),
  ('PASMA', 'pasma', 'pasma', 5),
  ('IPAF', 'ipaf', 'ipaf, mewp', 6),
  ('Telehandler', '', 'telehandler, a17, n010', 7),
  ('Forklift', '', 'forklift, fork lift, counterbalance', 8),
  ('Abrasive wheels', '', 'abrasive', 9),
  ('COSHH', '', 'coshh', 10);
