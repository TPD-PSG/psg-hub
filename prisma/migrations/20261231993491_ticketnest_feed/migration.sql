-- Ticketnest's numbers come from its own feed (PSG Apps › Ticketnest › Numbers)
UPDATE "DevApp" SET "feedKey" = 'ticketnest' WHERE "key" = 'ticketnest' AND "feedKey" IS NULL;
