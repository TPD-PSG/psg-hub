// CR- job numbers for crew work (8 Dec 2026, Toby): a crew-only quote is CR-26-NNN (kit hires stay
// R-), a booking linked to that quote shows its number, and a booking with no show, hire or build
// gets its own CR- number. Quotes and bookings share one run, so a number is never on both.
// Numbers already issued keep them.
import { prisma } from "@/lib/prisma";
import { nextRef, refPrefix } from "@/lib/numberStart";
import { readPlan } from "@/lib/crewPlanCore";

export const CREW_NUMBER_PREFIX = "CR";

/** Every CR- number used that year, on crew quotes and on bookings. */
export async function crewNumbersUsed(year: number) {
  const startsWith = refPrefix(CREW_NUMBER_PREFIX, year);
  const [hires, plans] = await Promise.all([
    prisma.rentalHire.findMany({ where: { number: { startsWith } }, select: { number: true } }),
    prisma.crewPlan.findMany({ where: { number: { startsWith } }, select: { number: true } }),
  ]);
  return [...hires.map(h => h.number), ...plans.map(p => p.number!)];
}

export const nextCrewNumber = async (year: number) => nextRef(CREW_NUMBER_PREFIX, year, 3, await crewNumbersUsed(year));

/**
 * Give a booking its own CR- number if it needs one: not a template, not linked to a show, hire or
 * build (those have the job's number), and no number yet. The year is its first day's (else this
 * year). Returns the number, or null.
 */
export async function numberUnlinkedPlan(planId: number): Promise<string | null> {
  const p = await prisma.crewPlan.findUnique({ where: { id: planId }, select: { isTemplate: true, number: true, productionId: true, hireId: true, jobId: true, content: true } });
  if (!p || p.isTemplate || p.number || p.productionId || p.hireId || p.jobId) return null;
  const first = readPlan(p.content).days.map(d => d.date).filter(Boolean).sort()[0];
  const year = first ? Number(first.slice(0, 4)) : new Date().getUTCFullYear();
  for (let attempt = 0; attempt < 3; attempt++) {
    const number = await nextCrewNumber(year);
    if (await prisma.rentalHire.count({ where: { number } })) continue;
    try {
      await prisma.crewPlan.update({ where: { id: planId }, data: { number } });
      return number;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // taken at the same moment: try the next
    }
  }
  return null;
}
