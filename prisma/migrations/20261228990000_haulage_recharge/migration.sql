-- Haulage left out of a recharge stays listed (12 Dec 2026): Finance's "Don't recharge" no longer unticks
-- "Rechargeable to client"; this records the choice instead, like PSG expenses and claims.
ALTER TABLE "HaulageMovement" ADD COLUMN "recharge" BOOLEAN NOT NULL DEFAULT true;
