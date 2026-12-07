-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CrewPayRate" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "position" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "workerType" TEXT NOT NULL DEFAULT 'freelancer',
    "dayRate" REAL NOT NULL,
    "halfDayRate" REAL,
    "hourRate" REAL,
    "overtimeAfter" REAL,
    "overtimeRate" REAL,
    "minHours" REAL,
    "notes" TEXT,
    "chargeUnit" TEXT,
    "chargeRate" REAL,
    "chargeHalfDayRate" REAL,
    "chargeHours" REAL,
    "clientNotes" TEXT,
    "onRateCard" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_CrewPayRate" ("createdAt", "dayRate", "halfDayRate", "hourRate", "id", "key", "minHours", "notes", "overtimeAfter", "overtimeRate", "position", "sortOrder", "updatedAt", "workerType") SELECT "createdAt", "dayRate", "halfDayRate", "hourRate", "id", "key", "minHours", "notes", "overtimeAfter", "overtimeRate", "position", "sortOrder", "updatedAt", "workerType" FROM "CrewPayRate";
DROP TABLE "CrewPayRate";
ALTER TABLE "new_CrewPayRate" RENAME TO "CrewPayRate";
CREATE UNIQUE INDEX "CrewPayRate_key_key" ON "CrewPayRate"("key");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;


-- One crew rate card (7 Dec 2026): copy the Rentals spaces' crew rates (pay and client charge) onto
-- the PSG card. A role already on the card gets the charge; a new role comes on, by the hour as crew,
-- else by the day as a freelancer. CrewRate is left as it was (no longer read).
UPDATE "CrewPayRate" SET
  "chargeUnit" = (SELECT c."unit" FROM "CrewRate" c WHERE lower(trim(c."role")) = "CrewPayRate"."key" AND c."archived" = 0 AND c."chargeRate" IS NOT NULL ORDER BY c."id" LIMIT 1),
  "chargeHours" = (SELECT c."hours" FROM "CrewRate" c WHERE lower(trim(c."role")) = "CrewPayRate"."key" AND c."archived" = 0 AND c."chargeRate" IS NOT NULL ORDER BY c."id" LIMIT 1),
  "clientNotes" = (SELECT c."notes" FROM "CrewRate" c WHERE lower(trim(c."role")) = "CrewPayRate"."key" AND c."archived" = 0 AND c."chargeRate" IS NOT NULL ORDER BY c."id" LIMIT 1),
  "onRateCard" = COALESCE((SELECT c."onRateCard" FROM "CrewRate" c WHERE lower(trim(c."role")) = "CrewPayRate"."key" AND c."archived" = 0 AND c."chargeRate" IS NOT NULL ORDER BY c."id" LIMIT 1), 1),
  "chargeRate" = (SELECT c."chargeRate" FROM "CrewRate" c WHERE lower(trim(c."role")) = "CrewPayRate"."key" AND c."archived" = 0 AND c."chargeRate" IS NOT NULL ORDER BY c."id" LIMIT 1)
WHERE "chargeRate" IS NULL AND EXISTS (SELECT 1 FROM "CrewRate" c WHERE lower(trim(c."role")) = "CrewPayRate"."key" AND c."archived" = 0 AND c."chargeRate" IS NOT NULL);

INSERT INTO "CrewPayRate" ("position", "key", "workerType", "dayRate", "hourRate", "chargeUnit", "chargeRate", "chargeHours", "clientNotes", "onRateCard", "sortOrder", "createdAt", "updatedAt")
SELECT c."role", lower(trim(c."role")),
  CASE c."unit" WHEN 'hour' THEN 'crew' ELSE 'freelancer' END,
  CASE c."unit" WHEN 'hour' THEN 0 ELSE COALESCE(c."payRate", 0) END,
  CASE c."unit" WHEN 'hour' THEN COALESCE(c."payRate", 0) ELSE NULL END,
  CASE WHEN c."chargeRate" IS NULL THEN NULL ELSE c."unit" END, c."chargeRate", c."hours", c."notes", c."onRateCard", 1000 + c."sortOrder",
  strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now'), strftime('%Y-%m-%dT%H:%M:%f+00:00', 'now')
FROM "CrewRate" c
WHERE c."archived" = 0
  AND NOT EXISTS (SELECT 1 FROM "CrewPayRate" p WHERE p."key" = lower(trim(c."role")))
  AND c."id" = (SELECT min(c2."id") FROM "CrewRate" c2 WHERE c2."archived" = 0 AND lower(trim(c2."role")) = lower(trim(c."role")));
