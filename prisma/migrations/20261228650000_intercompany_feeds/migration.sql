-- Inter-company charges stage 3 (11 Dec 2026): bills, Sage rows and ad spend on a month
ALTER TABLE "IcLine" ADD COLUMN "sourceRef" TEXT;
ALTER TABLE "IcLine" ADD COLUMN "sourceDate" DATETIME;
ALTER TABLE "IcLine" ADD COLUMN "excluded" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "IcLine_source_sourceId_idx" ON "IcLine"("source", "sourceId");
