// Damage photos on rental kit (3 Dec 2026). Taken at check-in they go on the hire and on the repair
// the damage opened; taken on a repair later, on that repair (and its hire, if it came from one).
// Every one is kept with the unit. Staff of the rentals space only: clients don't see them.
import { prisma } from "@/lib/prisma";

export const PHOTO_SELECT = { id: true, caption: true, createdAt: true, unitId: true, hireUnitId: true, repairId: true, takenBy: { select: { name: true } }, unit: { select: { barcode: true, product: { select: { name: true } } } } } as const;
export const MAX_RENTAL_PHOTOS = 12; // on one check-in or one repair

/** Where a new photo goes: from a check-in row, or a repair. */
export async function photoTarget(b: { hireUnitId?: unknown; repairId?: unknown }) {
  if (b.hireUnitId != null) {
    const hu = await prisma.rentalHireUnit.findUnique({ where: { id: Number(b.hireUnitId) || 0 }, select: { id: true, unitId: true, hireId: true, hire: { select: { entityId: true } } } });
    if (!hu) return null;
    // The repair this check-in opened, if it's still open
    const repair = await prisma.rentalRepair.findFirst({ where: { unitId: hu.unitId, hireId: hu.hireId, status: "open" }, orderBy: { id: "desc" }, select: { id: true } });
    return { entityId: hu.hire.entityId, unitId: hu.unitId, hireId: hu.hireId, hireUnitId: hu.id, repairId: repair?.id ?? null, count: { hireUnitId: hu.id } };
  }
  if (b.repairId != null) {
    const r = await prisma.rentalRepair.findUnique({ where: { id: Number(b.repairId) || 0 }, select: { id: true, entityId: true, unitId: true, hireId: true } });
    if (!r) return null;
    return { entityId: r.entityId, unitId: r.unitId, hireId: r.hireId, hireUnitId: null, repairId: r.id, count: { repairId: r.id } };
  }
  return null;
}
