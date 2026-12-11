-- Crew bookings made from a confirmed crew quote didn't bring the quote's "Venue / site" over (11 Dec 2026).
-- Fill in the ones still blank: link the Venues entry named on its first line when exactly one has that
-- name, otherwise put the site text in as the booking's venue. Bookings with a venue already are left alone.
UPDATE "CrewPlan" SET "venueId" = (
  SELECT v."id" FROM "Venue" v JOIN "RentalHire" h ON h."id" = "CrewPlan"."hireId"
  WHERE lower(trim(v."name")) = lower(trim(CASE WHEN instr(h."deliveryTo", char(10)) > 0 THEN substr(h."deliveryTo", 1, instr(h."deliveryTo", char(10)) - 1) ELSE h."deliveryTo" END))
)
WHERE "hireId" IS NOT NULL AND "venueId" IS NULL AND ("venueText" IS NULL OR trim("venueText") = '')
  AND (SELECT count(*) FROM "Venue" v JOIN "RentalHire" h ON h."id" = "CrewPlan"."hireId"
       WHERE lower(trim(v."name")) = lower(trim(CASE WHEN instr(h."deliveryTo", char(10)) > 0 THEN substr(h."deliveryTo", 1, instr(h."deliveryTo", char(10)) - 1) ELSE h."deliveryTo" END))) = 1;

UPDATE "CrewPlan" SET "venueText" = substr(replace(trim((SELECT h."deliveryTo" FROM "RentalHire" h WHERE h."id" = "CrewPlan"."hireId")), char(10), ', '), 1, 200)
WHERE "hireId" IS NOT NULL AND "venueId" IS NULL AND ("venueText" IS NULL OR trim("venueText") = '')
  AND (SELECT trim(coalesce(h."deliveryTo", '')) FROM "RentalHire" h WHERE h."id" = "CrewPlan"."hireId") <> '';
