-- App icons for x-over, Nightrun, Ticketnest and Stagecycle (only where an app has no icon yet)
UPDATE "DevApp" SET "iconUrl" = '/app-icons/x-over.png' WHERE "key" = 'x-over' AND "iconUrl" IS NULL;
UPDATE "DevApp" SET "iconUrl" = '/app-icons/nightrun.png' WHERE "key" = 'nightrun' AND "iconUrl" IS NULL;
UPDATE "DevApp" SET "iconUrl" = '/app-icons/ticketnest.png' WHERE "key" = 'ticketnest' AND "iconUrl" IS NULL;
UPDATE "DevApp" SET "iconUrl" = '/app-icons/stagecycle.png' WHERE "key" = 'stagecycle' AND "iconUrl" IS NULL;
