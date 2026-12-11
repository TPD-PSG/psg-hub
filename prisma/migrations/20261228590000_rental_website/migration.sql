-- Rentals website (11 Dec 2026): "Show on the website" tick, web address, spec, in the box and a photo on each kit item
ALTER TABLE "RentalProduct" ADD COLUMN "onWebsite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RentalProduct" ADD COLUMN "webSlug" TEXT;
ALTER TABLE "RentalProduct" ADD COLUMN "webSpec" TEXT;
ALTER TABLE "RentalProduct" ADD COLUMN "inTheBox" TEXT;
ALTER TABLE "RentalProduct" ADD COLUMN "photoName" TEXT;
ALTER TABLE "RentalProduct" ADD COLUMN "photoMime" TEXT;
ALTER TABLE "RentalProduct" ADD COLUMN "photoKey" TEXT;
ALTER TABLE "RentalProduct" ADD COLUMN "photoData" TEXT;
ALTER TABLE "RentalProduct" ADD COLUMN "photoAt" DATETIME;
CREATE UNIQUE INDEX "RentalProduct_webSlug_key" ON "RentalProduct"("webSlug");
