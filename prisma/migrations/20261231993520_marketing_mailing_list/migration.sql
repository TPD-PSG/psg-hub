-- PSG mailing list stage 1 (19 Dec 2026): one PSG list with a PSG news section and an Apps section.
-- App brands form the Apps section; appKey is the name each app uses when it sends contacts in
-- (stage 2). Stage Door and Stagestruck join as brands (Ticketnest keeps its own list). prefsAt
-- records when someone last saved their own choices on the email preferences page.
ALTER TABLE "MarketingBrand" ADD COLUMN "isApp" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MarketingBrand" ADD COLUMN "appKey" TEXT;
CREATE UNIQUE INDEX "MarketingBrand_appKey_key" ON "MarketingBrand"("appKey");
ALTER TABLE "MarketingContact" ADD COLUMN "prefsAt" DATETIME;

INSERT INTO "MarketingBrand" ("name", "color", "voice", "guidance", "website", "sortOrder", "updatedAt", "entityId")
  SELECT v."name", v."color", v."voice", v."guidance", v."website", v."sortOrder", CURRENT_TIMESTAMP,
    (SELECT "id" FROM "Entity" WHERE "name" LIKE '%Apps%' ORDER BY "id" LIMIT 1)
  FROM (
    SELECT 'Stage Door' AS "name", '#ffb020' AS "color",
      'Clear and reassuring, for venue managers, duty managers and health and safety leads. Plain words about signing in, visitors, contractors and fire roll calls.' AS "voice",
      'Stage Door is our reception sign-in and fire roll call app for theatres, workshops and studios. Talk about what it does and the problems it solves; never invent customers, figures or results. Link to the website.' AS "guidance",
      'https://www.stage-door.app' AS "website", 7 AS "sortOrder"
    UNION ALL SELECT 'Stagestruck', '#c4b5fd',
      'Friendly and encouraging, for amateur dramatic societies and school drama teachers. No industry jargon.',
      'Stagestruck is our app for amateur and school shows: cast, rehearsals and the show itself. Talk about what it does; never invent customers, figures or results. Link to the website.',
      'https://stage-struck.app', 8
  ) v
  WHERE NOT EXISTS (SELECT 1 FROM "MarketingBrand" b WHERE b."name" = v."name");

UPDATE "MarketingBrand" SET "isApp" = true, "appKey" = CASE "name"
    WHEN 'Stage Door' THEN 'stage-door'
    WHEN 'Stagecycle' THEN 'stagecycle'
    WHEN 'Night Run' THEN 'night-run'
    WHEN 'x-over' THEN 'x-over'
    WHEN 'Stagestruck' THEN 'stagestruck'
  END
  WHERE "name" IN ('Stage Door', 'Stagecycle', 'Night Run', 'x-over', 'Stagestruck')
    AND "id" = (SELECT MIN(b2."id") FROM "MarketingBrand" b2 WHERE b2."name" = "MarketingBrand"."name");
