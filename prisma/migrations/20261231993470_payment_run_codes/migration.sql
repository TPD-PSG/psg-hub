-- 18 Dec 2026 (Toby): runs numbered per company ("PSG 1", "TWS 1"); remittances sent by themselves on the pay
-- day (remitDoneAt: when the Hub sent them); weekly runs only for PSG and TWS ("PSG Rentals and Apps shouldn't
-- have their own payment runs")
-- Weekly runs made on 18 Dec with the wrong cut-off (same week's Friday): those nobody has approved or made a
-- Wise file for go, and the Hub makes them again within the hour with the right one (the week after)
DELETE FROM "PaymentRun" WHERE "standing" = 1 AND "status" = 'draft' AND "approvedAt" IS NULL AND "wiseAt" IS NULL;
ALTER TABLE "PaymentRun" ADD COLUMN "code" TEXT;
ALTER TABLE "PaymentRun" ADD COLUMN "seq" INTEGER;
ALTER TABLE "PaymentRun" ADD COLUMN "remitDoneAt" DATETIME;
UPDATE "PaymentRun" SET "seq" = (SELECT COUNT(*) FROM "PaymentRun" p2 WHERE COALESCE(p2."entityId", 0) = COALESCE("PaymentRun"."entityId", 0) AND p2."id" <= "PaymentRun"."id");
UPDATE "PaymentRun" SET "code" = COALESCE((SELECT UPPER(NULLIF(TRIM(e."shortName"), '')) FROM "Entity" e WHERE e."id" = "PaymentRun"."entityId"), 'RUN') || ' ' || "seq";
UPDATE "Setting" SET "value" = (
  SELECT json_group_array("id") FROM "Entity" WHERE "archived" = 0 AND (
    "id" IN (SELECT "psgEntityId" FROM "IcSettings" WHERE "id" = 1 UNION SELECT "twsEntityId" FROM "IcSettings" WHERE "id" = 1)
    OR (NOT EXISTS (SELECT 1 FROM "IcSettings" WHERE "id" = 1 AND ("psgEntityId" IS NOT NULL OR "twsEntityId" IS NOT NULL)) AND UPPER("shortName") IN ('PSG', 'TWS'))
  )
) WHERE "key" = 'payment_runs_weekly';
