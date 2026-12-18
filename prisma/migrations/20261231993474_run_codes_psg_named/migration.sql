-- 18 Dec 2026: the first code backfill used a company's short name only, so PSG's 11 Dec run (its company has
-- no short name) became "RUN 1". New runs use the initials ("PSG"), so this one is "PSG n" too.
UPDATE "PaymentRun" SET "code" = 'PSG ' || "seq"
WHERE "code" LIKE 'RUN %' AND "entityId" IN (SELECT "id" FROM "Entity" WHERE "name" LIKE 'Production Solutions Group%');
