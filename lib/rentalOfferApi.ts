// What the Weekly offers page gets for an offer (rentals website stage 4, 11 Dec 2026)
import type { Prisma } from "@prisma/client";

export const OFFER_SELECT = {
  id: true, startsOn: true, endsOn: true, allPct: true, status: true, approvedAt: true, autoFilled: true, createdAt: true, updatedAt: true,
  items: { orderBy: { product: { name: "asc" } }, select: { productId: true, pct: true, quietDays: true, product: { select: { name: true, category: true, dayRate: true, weekRate: true, onWebsite: true, archived: true } } } },
} satisfies Prisma.RentalOfferSelect;
