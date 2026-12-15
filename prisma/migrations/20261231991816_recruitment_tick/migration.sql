-- Recruitment tick in Admin › Users (15 Dec 2026, Toby: no way to turn it off for someone). Every staff
-- login could open Recruitment, so the tick goes on for each of them now; untick it to take it away.
UPDATE "User" SET "permissions" = json_set("permissions", '$.modules[#]', 'recruitment')
WHERE "role" = 'member' AND "permissions" IS NOT NULL AND json_valid("permissions")
  AND json_type("permissions", '$.modules') = 'array'
  AND NOT EXISTS (SELECT 1 FROM json_each("User"."permissions", '$.modules') WHERE value = 'recruitment');
