-- Rental accessories (5 Dec 2026): a product's accessories are other products that go out with it,
-- added free under it on a hire. A hire line remembers which product's accessory it is.
CREATE TABLE "RentalAccessory" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productId" INTEGER NOT NULL,
    "accessoryId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "RentalAccessory_productId_fkey" FOREIGN KEY ("productId") REFERENCES "RentalProduct" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RentalAccessory_accessoryId_fkey" FOREIGN KEY ("accessoryId") REFERENCES "RentalProduct" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RentalAccessory_productId_accessoryId_key" ON "RentalAccessory"("productId", "accessoryId");
CREATE INDEX "RentalAccessory_accessoryId_idx" ON "RentalAccessory"("accessoryId");
ALTER TABLE "RentalHireLine" ADD COLUMN "accessoryOf" INTEGER;
