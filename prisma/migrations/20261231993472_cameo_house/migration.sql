-- 18 Dec 2026 (Toby): "add Cameo House as another property". Cockshute stays property 1 (made here if nobody has
-- opened Property yet, so Cameo House never takes its place); Cameo House is added once. Its address is typed in
-- on the Property page.
INSERT OR IGNORE INTO "Property" ("id", "name", "createdAt", "updatedAt")
VALUES (1, 'Cockshute Industrial Estate', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
INSERT INTO "Property" ("name", "createdAt", "updatedAt")
SELECT 'Cameo House', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE NOT EXISTS (SELECT 1 FROM "Property" WHERE lower("name") LIKE 'cameo house%');
