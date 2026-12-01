-- Build contacts' emails in lower case (1 Dec 2026), so a designer contact typed with capitals
-- still matches the designer's Hub login and their builds show in the designer portal.
UPDATE "JobContact" SET "email" = lower(trim("email")) WHERE "email" IS NOT NULL AND "email" <> lower(trim("email"));
