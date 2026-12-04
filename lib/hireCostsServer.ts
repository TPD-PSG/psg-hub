// Travel and stay on a hire, on the server (5 Dec 2026): saving a cost (its description written from
// what it is and who it's for), keeping its client charge line in step, and the rooms the crew booked
// on the hire may still need. Rules in lib/hireCosts.
import { prisma } from "@/lib/prisma";
import { FLAG_SELECT } from "@/lib/rentalHires";
import { costDescription, roomsToBook, type CostIn } from "@/lib/hireCosts";

export const COST_INCLUDE = {
  crew: { select: { id: true, name: true } },
  hotel: { select: { id: true, name: true, city: true } },
  financeFlag: { select: FLAG_SELECT },
  charge: { select: { id: true } },
} as const;

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const at = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

/** Check a cost's section, person and hotel are real (and the section is this hire's). */
export async function checkRefs(hireId: number, d: CostIn): Promise<string | null> {
  if (d.sectionId && !(await prisma.rentalHireSection.findFirst({ where: { id: d.sectionId, hireId }, select: { id: true } }))) return "That section isn't on this hire";
  if (d.crewId && !(await prisma.crew.findUnique({ where: { id: d.crewId }, select: { id: true } }))) return "That person isn't in the crew directory";
  if (d.hotelId && !(await prisma.hotel.findUnique({ where: { id: d.hotelId }, select: { id: true } }))) return "That hotel isn't in the Hotels directory";
  return null;
}

/** Save a cost (new, or a change), then its charge line. */
export async function saveCost(hireId: number, d: CostIn, id?: number) {
  const [person, hotel] = await Promise.all([
    d.crewId ? prisma.crew.findUnique({ where: { id: d.crewId }, select: { name: true } }) : null,
    d.hotelId ? prisma.hotel.findUnique({ where: { id: d.hotelId }, select: { name: true } }) : null,
  ]);
  const what = d.what ?? hotel?.name ?? null;
  const description = costDescription({ kind: d.kind, what, quantity: d.quantity, who: person?.name ?? d.who });
  const data = {
    kind: d.kind, what: d.what, description, crewId: d.crewId, who: d.crewId ? null : d.who, hotelId: d.hotelId, sectionId: d.sectionId,
    date: at(d.date), endDate: at(d.endDate), quantity: d.quantity, unitCost: d.unitCost, unitPrice: d.unitPrice,
    supplierName: d.supplierName ?? (d.kind === "hotel" ? hotel?.name ?? null : null), reference: d.reference, status: d.status, notes: d.notes,
  };
  const cost = id ? await prisma.rentalHireCost.update({ where: { id }, data }) : await prisma.rentalHireCost.create({ data: { ...data, hireId, sortOrder: await prisma.rentalHireCost.count({ where: { hireId } }) } });
  await syncCostCharge(cost.id);
  return prisma.rentalHireCost.findUnique({ where: { id: cost.id }, include: COST_INCLUDE });
}

/**
 * A cost the client is charged for has a charge line on the hire: its quantity at the client's
 * price, in its section. The line has no cost of its own (the cost is counted once, from here).
 * No client price removes the line.
 */
export async function syncCostCharge(costId: number) {
  const c = await prisma.rentalHireCost.findUnique({ where: { id: costId }, select: { id: true, hireId: true, description: true, quantity: true, unitPrice: true, sectionId: true, charge: { select: { id: true } } } });
  if (!c) return;
  if (c.unitPrice == null) { if (c.charge) await prisma.rentalHireCharge.delete({ where: { id: c.charge.id } }); return; }
  const data = { description: c.description, quantity: c.quantity, unitPrice: c.unitPrice, unitCost: null, sectionId: c.sectionId };
  if (c.charge) await prisma.rentalHireCharge.update({ where: { id: c.charge.id }, data });
  else await prisma.rentalHireCharge.create({ data: { ...data, hireId: c.hireId, costId: c.id, sortOrder: 600 } });
}

/** A hire's travel and stay: its costs, and the rooms the crew booked on it may still need. */
export async function costsState(hireId: number) {
  const [costs, offers] = await Promise.all([
    prisma.rentalHireCost.findMany({ where: { hireId }, include: COST_INCLUDE, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.crewOffer.findMany({ where: { status: "booked", job: { hireId } }, select: { crewId: true, crew: { select: { name: true } }, job: { select: { role: true, runDays: true } } } }),
  ]);
  const rooms = roomsToBook(
    offers.map(o => ({ crewId: o.crewId, name: o.crew.name, role: o.job.role, runDays: o.job.runDays })),
    costs.filter(c => c.kind === "hotel").map(c => ({ crewId: c.crewId, date: day(c.date), endDate: day(c.endDate) })),
  );
  const total = Math.round(costs.reduce((a, c) => a + c.quantity * c.unitCost, 0) * 100) / 100;
  // The people booked on the hire, to pick who a cost is for
  const people = [...new Map(offers.map(o => [o.crewId, { id: o.crewId, name: o.crew.name }])).values()].sort((a, b) => a.name.localeCompare(b.name));
  return { costs, rooms, people, total, toBook: costs.filter(c => c.status === "needed").length };
}

/** A cost as the form fills it back in (dates as days). */
export const costOut = <T extends { date: Date | null; endDate: Date | null }>(c: T) => ({ ...c, date: day(c.date), endDate: day(c.endDate) });
