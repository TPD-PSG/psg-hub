-- Events stage 2.8: proposals sent as a link, tracked, accepted and signed
ALTER TABLE "EventProposal" ADD COLUMN "depositPercent" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "EventProposal" ADD COLUMN "code" TEXT;
ALTER TABLE "EventProposal" ADD COLUMN "sentAt" DATETIME;
ALTER TABLE "EventProposal" ADD COLUMN "sentTo" TEXT;
ALTER TABLE "EventProposal" ADD COLUMN "sentById" INTEGER;
ALTER TABLE "EventProposal" ADD COLUMN "emailed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "EventProposal" ADD COLUMN "openedAt" DATETIME;
ALTER TABLE "EventProposal" ADD COLUMN "lastOpenedAt" DATETIME;
ALTER TABLE "EventProposal" ADD COLUMN "alertedAt" DATETIME;
ALTER TABLE "EventProposal" ADD COLUMN "chosenOption" TEXT;
ALTER TABLE "EventProposal" ADD COLUMN "chosenPrice" REAL;
ALTER TABLE "EventProposal" ADD COLUMN "termsVersion" INTEGER;
ALTER TABLE "EventProposal" ADD COLUMN "acceptedAt" DATETIME;
ALTER TABLE "EventProposal" ADD COLUMN "signedName" TEXT;
ALTER TABLE "EventProposal" ADD COLUMN "signedPosition" TEXT;
ALTER TABLE "EventProposal" ADD COLUMN "signedEmail" TEXT;
ALTER TABLE "EventProposal" ADD COLUMN "signature" TEXT;
ALTER TABLE "EventProposal" ADD COLUMN "signedIp" TEXT;
ALTER TABLE "EventProposal" ADD COLUMN "eventRecordId" INTEGER;
ALTER TABLE "EventProposal" ADD COLUMN "replacedById" INTEGER;
CREATE UNIQUE INDEX "EventProposal_code_key" ON "EventProposal"("code");

CREATE TABLE "EventProposalView" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "proposalId" INTEGER NOT NULL,
    "visitor" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "sections" TEXT NOT NULL DEFAULT '{}',
    "options" TEXT NOT NULL DEFAULT '{}',
    CONSTRAINT "EventProposalView_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "EventProposal" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EventProposalView_proposalId_visitor_key" ON "EventProposalView"("proposalId", "visitor");
