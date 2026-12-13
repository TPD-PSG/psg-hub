-- Projections: sign-off, rolling the real figures in, quarterly reviews (13 Dec 2026)
ALTER TABLE "ProjectionVersion" ADD COLUMN "signedAt" DATETIME;
ALTER TABLE "ProjectionVersion" ADD COLUMN "signedById" INTEGER;
ALTER TABLE "ProjectionVersion" ADD COLUMN "signedNote" TEXT;
ALTER TABLE "ProjectionVersion" ADD COLUMN "actualWeeks" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ProjectionVersion" ADD COLUMN "rolledFromId" INTEGER;

CREATE TABLE "ProjectionReview" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "projectionId" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "quarterEnd" DATETIME NOT NULL,
    "versionId" INTEGER,
    "figures" TEXT NOT NULL DEFAULT '{}',
    "figuresAt" DATETIME,
    "summary" TEXT NOT NULL DEFAULT '',
    "actions" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '{}',
    "createdById" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "signedAt" DATETIME,
    "signedById" INTEGER,
    "remindedAt" DATETIME,
    CONSTRAINT "ProjectionReview_projectionId_fkey" FOREIGN KEY ("projectionId") REFERENCES "Projection" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ProjectionReview_projectionId_quarter_key" ON "ProjectionReview"("projectionId", "quarter");
