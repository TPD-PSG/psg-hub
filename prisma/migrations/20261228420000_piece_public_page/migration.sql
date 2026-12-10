-- A scenery label's no-login page (10 Dec 2026): a piece's own link, and certificate expiry dates
ALTER TABLE "BuildPart" ADD COLUMN "publicToken" TEXT;
CREATE UNIQUE INDEX "BuildPart_publicToken_key" ON "BuildPart"("publicToken");
ALTER TABLE "PieceFile" ADD COLUMN "expiresAt" DATETIME;
