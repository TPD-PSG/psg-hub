-- AlterTable
ALTER TABLE "Notification" ADD COLUMN "kind" TEXT;

-- CreateTable
CREATE TABLE "NotificationPref" (
    "userId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "hub" BOOLEAN NOT NULL,
    "email" BOOLEAN NOT NULL,
    "whatsapp" BOOLEAN NOT NULL,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("userId", "kind"),
    CONSTRAINT "NotificationPref_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

