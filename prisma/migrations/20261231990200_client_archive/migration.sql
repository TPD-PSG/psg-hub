-- Archived clients (13 Dec 2026): hidden from the Clients list and pickers, history kept.
ALTER TABLE "Client" ADD COLUMN "archivedAt" DATETIME;
