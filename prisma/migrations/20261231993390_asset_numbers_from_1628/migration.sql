-- 16 Dec 2026 (Toby): asset numbers start at A-1628, and assets already numbered A-<digits> move up to
-- A-1628 on, in the order they were numbered. Kept as they are: old tags (not A-<digits>), and assets
-- moved to Kit and stock (their unit's barcode is the old number). A number a kit unit or a kept asset
-- already has is skipped. Each renumbered asset gets a line in its history.

CREATE TEMP TABLE "asset_renum" AS
  SELECT "id", "number" AS "old",
         ROW_NUMBER() OVER (ORDER BY CAST(substr("number", 3) AS INTEGER), "id") AS "rn"
  FROM "Asset"
  WHERE "number" GLOB 'A-[0-9]*' AND substr("number", 3) NOT GLOB '*[^0-9]*' AND "status" <> 'moved';

-- the free numbers from 1628 up, in order, skipping any a kept asset or a kit unit already has
CREATE TEMP TABLE "asset_free" AS
  WITH RECURSIVE "seq"("n") AS (
    SELECT 1628
    UNION ALL
    SELECT "n" + 1 FROM "seq" WHERE "n" < 1628 + (SELECT COUNT(*) FROM "asset_renum") + 5000
  )
  SELECT "n", ROW_NUMBER() OVER (ORDER BY "n") AS "rn"
  FROM "seq"
  WHERE 'A-' || printf('%04d', "n") NOT IN (SELECT "number" FROM "Asset" WHERE "id" NOT IN (SELECT "id" FROM "asset_renum"))
    AND 'A-' || printf('%04d', "n") NOT IN (SELECT "barcode" FROM "RentalUnit");

-- out of the way first, so no two ever share a number on the way
UPDATE "Asset" SET "number" = 'RENUM-' || "id" WHERE "id" IN (SELECT "id" FROM "asset_renum");

UPDATE "Asset" SET "number" = (
  SELECT 'A-' || printf('%04d', f."n") FROM "asset_renum" r JOIN "asset_free" f ON f."rn" = r."rn" WHERE r."id" = "Asset"."id"
) WHERE "id" IN (SELECT "id" FROM "asset_renum");

INSERT INTO "AssetEvent" ("assetId", "at", "kind", "text")
  SELECT r."id", strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now'), 'edited',
         'Number changed from ' || r."old" || ' to ' || a."number" || ' (asset numbers now start at A-1628): print a new label'
  FROM "asset_renum" r JOIN "Asset" a ON a."id" = r."id"
  WHERE a."number" <> r."old";

DROP TABLE "asset_renum";
DROP TABLE "asset_free";
