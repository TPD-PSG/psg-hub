-- Event quotes (3 Dec 2026): a hire's kit and charges grouped into sections, each with the
-- hire's dates or its own; costs on charges for the margin; one price per section on the PDF.
CREATE TABLE "RentalHireSection" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hireId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "outDate" DATETIME,
    "returnDate" DATETIME,
    "chargeDays" REAL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "RentalHireSection_hireId_fkey" FOREIGN KEY ("hireId") REFERENCES "RentalHire" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "RentalHireSection_hireId_idx" ON "RentalHireSection"("hireId");

ALTER TABLE "RentalHire" ADD COLUMN "pdfDetail" TEXT NOT NULL DEFAULT 'lines';
ALTER TABLE "RentalHireLine" ADD COLUMN "sectionId" INTEGER REFERENCES "RentalHireSection" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "RentalHireLine_sectionId_idx" ON "RentalHireLine"("sectionId");
ALTER TABLE "RentalHireCharge" ADD COLUMN "unitCost" REAL;
ALTER TABLE "RentalHireCharge" ADD COLUMN "sectionId" INTEGER REFERENCES "RentalHireSection" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RentalSubHire" ADD COLUMN "sectionId" INTEGER REFERENCES "RentalHireSection" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CrewJob" ADD COLUMN "sectionId" INTEGER REFERENCES "RentalHireSection" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
