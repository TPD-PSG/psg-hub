-- Marketing (6 Dec 2026): Night Run, Stagecycle and x-over join as brands (build pack decision
-- "Other brands"), each with its own voice, website and channels. They belong to the apps company
-- where the Hub has one. No accounts are connected yet; approvers are the admins until named. The bot
-- only drafts for a brand when there's something to post about (for these, the briefs written for
-- them), so nothing is drafted or posted until someone asks. Added only if not already there.
INSERT INTO "MarketingBrand" ("name", "color", "voice", "guidance", "website", "sortOrder", "updatedAt", "entityId")
  SELECT v."name", v."color", v."voice", v."guidance", v."website", v."sortOrder", CURRENT_TIMESTAMP,
    (SELECT "id" FROM "Entity" WHERE "name" LIKE '%Apps%' ORDER BY "id" LIMIT 1)
  FROM (
    SELECT 'Night Run' AS "name", '#7dd3fc' AS "color",
      'Practical and calm, for transport managers and production managers. Plain words about trucks, drivers, get-outs and overnight moves. Short and useful.' AS "voice",
      'Night Run is our app for planning theatre and touring transport (trucks, drivers, journeys and loads). Talk about what it does and the problems it solves; never invent customers, figures or results. Link to the website.' AS "guidance",
      'https://www.night-run.app' AS "website", 4 AS "sortOrder"
    UNION ALL SELECT 'Stagecycle', '#bef264',
      'Thoughtful and practical about sustainability in theatre, never preachy. Real numbers only, with how they were worked out.',
      'Stagecycle is our app for tracking a production''s materials, energy, transport and end of life, and giving sets a second life. Follow the UK Green Claims Code: no "carbon neutral", "net zero" or "eco-friendly" claims, and no figures that aren''t from the app with their method. Never invent customers. Link to the website.',
      'https://www.stagecycle.app', 5
    UNION ALL SELECT 'x-over', '#f9a8d4',
      'Warm and knowledgeable, for company managers and stage managers. Speaks their language (tracks, covers, calls, show reports) without jargon for its own sake.',
      'x-over is our app for running a theatre company: company management, stage management, schedules and the people side. Talk about what it does; never invent customers, figures or results. Link to the website.',
      'https://www.x-over.app', 6
  ) v
  WHERE NOT EXISTS (SELECT 1 FROM "MarketingBrand" b WHERE b."name" = v."name");

-- LinkedIn and Instagram for each (not connected yet; change them on Brands, budgets & approvers)
INSERT INTO "MarketingChannel" ("brandId", "platform")
  SELECT b."id", c."p" FROM "MarketingBrand" b JOIN (
    SELECT 'linkedin' AS "p" UNION ALL SELECT 'instagram'
  ) c
  WHERE b."name" IN ('Night Run', 'Stagecycle', 'x-over')
    AND NOT EXISTS (SELECT 1 FROM "MarketingChannel" x WHERE x."brandId" = b."id" AND x."platform" = c."p");
