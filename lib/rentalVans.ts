// Rentals website stage 6 (11 Dec 2026): vans already going your way, with the database.
import { prisma } from "@/lib/prisma";
import { addDaysYmd, ukToday } from "@/lib/rentalOffersCore";
import { VAN_DAYS, type VanTripIn } from "@/lib/rentalVansCore";

/** Night Run's full list of upcoming trips with space: new and changed ones saved, ones no longer on it switched off. */
export async function saveTrips(trips: VanTripIn[], source = "night_run") {
  const today = ukToday();
  const had = await prisma.rentalVanTrip.findMany({ where: { source }, select: { id: true, externalId: true } });
  const ids = new Set(trips.map(t => t.externalId));
  for (const t of trips) {
    await prisma.rentalVanTrip.upsert({ where: { source_externalId: { source, externalId: t.externalId } }, create: { source, ...t }, update: { ...t, active: true } });
  }
  const off = had.filter(h => !ids.has(h.externalId)).map(h => h.id);
  const gone = off.length ? (await prisma.rentalVanTrip.updateMany({ where: { id: { in: off }, active: true, day: { gte: today } }, data: { active: false } })).count : 0;
  return { saved: trips.length, removed: gone };
}

export async function vanPct(entityId: number) {
  return (await prisma.rentalOfferSettings.findUnique({ where: { entityId }, select: { vanPct: true } }))?.vanPct ?? 30;
}

/** Vans going from today to 6 weeks ahead (soonest first). */
export function upcomingVans(now = new Date()) {
  const today = ukToday(now);
  return prisma.rentalVanTrip.findMany({ where: { active: true, day: { gte: today, lte: addDaysYmd(today, VAN_DAYS) } }, orderBy: [{ day: "asc" }, { town: "asc" }], select: { id: true, day: true, town: true, postcode: true, fromTown: true, note: true, updatedAt: true } });
}
