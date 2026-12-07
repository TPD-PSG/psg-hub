// Keeps a tour's stop numbers 1, 2, 3… in date order (roadmap, Tom, 7 Dec 2026). Run after a stop is
// added, re-dated, moved or removed. The rule itself is in lib/tourStops.ts.
import { prisma } from "@/lib/prisma";
import { renumbered } from "@/lib/tourStops";

/** Renumbers the production's stops; `move` puts one undated stop at a number first. Returns how many changed. */
export async function renumberStops(productionId: number, move?: { id: number; to: number }): Promise<number> {
  const stops = await prisma.tourStop.findMany({
    where: { productionId },
    select: { id: true, stopNumber: true, loadInDate: true, startDate: true, performanceStart: true },
  });
  const changes = renumbered(stops, move);
  if (changes.length) await prisma.$transaction(changes.map(([id, n]) => prisma.tourStop.update({ where: { id }, data: { stopNumber: n } })));
  return changes.length;
}
