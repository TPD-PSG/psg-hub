-- 19 Dec 2026: Events stage 1.4, where an event came from (a won quote or tender, or a copy of another event)
ALTER TABLE "EventRecord" ADD COLUMN "quoteId" INTEGER;
ALTER TABLE "EventRecord" ADD COLUMN "tenderId" INTEGER;
ALTER TABLE "EventRecord" ADD COLUMN "copiedFromId" INTEGER;
CREATE UNIQUE INDEX "EventRecord_quoteId_key" ON "EventRecord"("quoteId");
CREATE UNIQUE INDEX "EventRecord_tenderId_key" ON "EventRecord"("tenderId");
