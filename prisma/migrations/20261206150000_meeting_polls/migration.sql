-- Meeting polls (Dec 2026)
CREATE TABLE "MeetingPoll" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "productionId" INTEGER,
    "lengthMins" INTEGER NOT NULL DEFAULT 60,
    "whereKind" TEXT NOT NULL DEFAULT 'teams',
    "whereText" TEXT,
    "note" TEXT,
    "closesAt" DATETIME,
    "ifNeedBe" BOOLEAN NOT NULL DEFAULT true,
    "showVotes" BOOLEAN NOT NULL DEFAULT true,
    "linkOn" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'open',
    "confirmedSlotId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MeetingPoll_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MeetingPoll_productionId_fkey" FOREIGN KEY ("productionId") REFERENCES "Production" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MeetingPoll_code_key" ON "MeetingPoll"("code");
CREATE INDEX "MeetingPoll_ownerId_idx" ON "MeetingPoll"("ownerId");
CREATE INDEX "MeetingPoll_productionId_idx" ON "MeetingPoll"("productionId");

CREATE TABLE "MeetingPollSlot" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pollId" INTEGER NOT NULL,
    "startAt" DATETIME NOT NULL,
    CONSTRAINT "MeetingPollSlot_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "MeetingPoll" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "MeetingPollSlot_pollId_idx" ON "MeetingPollSlot"("pollId");

CREATE TABLE "MeetingPollInvitee" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pollId" INTEGER NOT NULL,
    "userId" INTEGER,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "mustAttend" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "MeetingPollInvitee_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "MeetingPoll" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MeetingPollInvitee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "MeetingPollInvitee_pollId_idx" ON "MeetingPollInvitee"("pollId");
CREATE INDEX "MeetingPollInvitee_userId_idx" ON "MeetingPollInvitee"("userId");

CREATE TABLE "MeetingPollVote" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "pollId" INTEGER NOT NULL,
    "slotId" INTEGER NOT NULL,
    "voterKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "userId" INTEGER,
    "answer" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MeetingPollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "MeetingPoll" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MeetingPollVote_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "MeetingPollSlot" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "MeetingPollVote_slotId_voterKey_key" ON "MeetingPollVote"("slotId", "voterKey");
CREATE INDEX "MeetingPollVote_pollId_idx" ON "MeetingPollVote"("pollId");
