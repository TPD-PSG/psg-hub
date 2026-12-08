-- Hotels added from Google (8 Dec 2026): the place's id, so the same hotel isn't added twice
ALTER TABLE "Hotel" ADD COLUMN "googlePlaceId" TEXT;
CREATE UNIQUE INDEX "Hotel_googlePlaceId_key" ON "Hotel"("googlePlaceId");
