-- 18 Dec 2026 (Toby): weekly payment runs start ticked for every bank account the Hub has now (PSG's, TWS's):
-- each company that holds its own account. Finance can untick any under Finance › Payment runs.
INSERT OR IGNORE INTO "Setting" ("key", "value")
SELECT 'payment_runs_weekly', COALESCE((SELECT json_group_array("id") FROM "Entity" e
  WHERE e."archived" = 0 AND (e."bankWithId" IS NULL OR e."bankWithId" NOT IN (SELECT "id" FROM "Entity" x WHERE x."archived" = 0))), '[]');
