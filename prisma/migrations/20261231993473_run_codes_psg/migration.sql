-- 18 Dec 2026: runs made before companies were set on runs got the code "RUN n". They're PSG's (no company =
-- Production Solutions Group's account), so they're "PSG n", like the others.
UPDATE "PaymentRun" SET "code" = 'PSG ' || "seq" WHERE "entityId" IS NULL AND "code" LIKE 'RUN %';
