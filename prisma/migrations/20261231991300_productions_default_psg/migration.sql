-- 14 Dec 2026: productions made before a company was required go under Production Solutions Group.
-- If no such company is set up, nothing changes.
UPDATE "Production"
SET "entityId" = (
  SELECT "id" FROM "Entity"
  WHERE "archived" = false AND ("name" = 'Production Solutions Group' OR "shortName" = 'PSG')
  ORDER BY ("name" = 'Production Solutions Group') DESC, "id"
  LIMIT 1
)
WHERE "entityId" IS NULL
  AND EXISTS (SELECT 1 FROM "Entity" WHERE "archived" = false AND ("name" = 'Production Solutions Group' OR "shortName" = 'PSG'));
