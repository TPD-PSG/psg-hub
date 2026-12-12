-- Each Wise business account tagged to its company (13 Dec 2026): PSG and TWS have separate Wise
-- business accounts under one login. A line remembers which account it came from and that account's company.
ALTER TABLE "BankLine" ADD COLUMN "wiseProfileId" INTEGER;
ALTER TABLE "BankLine" ADD COLUMN "entityId" INTEGER;
CREATE INDEX "BankLine_entityId_status_idx" ON "BankLine"("entityId", "status");
-- Lines read so far came from the one account the Hub read: the company chosen for it, if any
UPDATE "BankLine" SET "entityId" = (SELECT CAST("value" AS INTEGER) FROM "Setting" WHERE "key" = 'wise.entityId')
  WHERE EXISTS (SELECT 1 FROM "Setting" WHERE "key" = 'wise.entityId' AND CAST("value" AS INTEGER) > 0);
