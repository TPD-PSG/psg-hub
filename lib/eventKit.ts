// Events stage 2.2 (19 Dec 2026, mock-up "Suppliers and kit"): what the rest of the Hub already holds for an
// event, read from its production: Rentals hires and sub-hires, crew bookings and offers, hotels and haulage.
// Plus the event's own power plan, accreditation and supplier schedule.
import { prisma } from "@/lib/prisma";
import { safeJson } from "@/lib/parse";
import { datedFor, sectionsFor, shortFor } from "@/lib/rentalHires";
import { readPlan } from "@/lib/crewPlanCore";
import { cleanPasses, cleanPower, PICK_BOOKED, planHeadcount, supplierSchedule } from "@/lib/eventsCore";

const day = (d: Date) => d.toISOString().slice(0, 10);

export async function kitJson(eventId: number, productionId: number) {
  const [rec, hires, jobs, plans, hotelBookings, moves, bookings] = await Promise.all([
    prisma.eventRecord.findUnique({ where: { id: eventId }, select: { powerPlan: true, passes: true } }),
    prisma.rentalHire.findMany({
      where: { productionId, status: { not: "cancelled" } }, orderBy: { outDate: "asc" },
      select: { id: true, number: true, title: true, status: true, outDate: true, returnDate: true, entityId: true, entity: { select: { slug: true } },
        lines: { select: { productId: true, quantity: true, sectionId: true } },
        subHires: { select: { id: true, description: true, quantity: true, status: true, supplierName: true, supplier: { select: { name: true } } } } },
    }),
    prisma.crewJob.findMany({ where: { productionId }, select: { places: true, offers: { where: { status: "booked" }, select: { id: true } } } }),
    prisma.crewPlan.findMany({
      where: { productionId, isTemplate: false, status: { not: "cancelled" } },
      select: { id: true, name: true, status: true, content: true, picks: { select: { status: true } },
        accommodations: { select: { hotelName: true, stays: { select: { checkIn: true, checkOut: true } } } } },
    }),
    prisma.hotelBooking.findMany({ where: { productionId }, select: { checkIn: true, checkOut: true, hotel: { select: { name: true } } } }),
    prisma.haulageMovement.findMany({ where: { productionId }, orderBy: { departureAt: "asc" }, select: { id: true, haulageCompany: true, vehicleInfo: true, fromLocation: true, toLocation: true, departureAt: true, cargo: true } }),
    prisma.eventBooking.findMany({ where: { eventRecordId: eventId }, select: { what: true, arriveAt: true, leaveAt: true, status: true, supplierName: true, supplier: { select: { name: true } } } }),
  ]);

  const kit = await Promise.all(hires.map(async h => {
    const secs = await sectionsFor(h.id, null);
    const short = await shortFor(h.entityId, { id: h.id, outDate: h.outDate, returnDate: h.returnDate, lines: datedFor(h, secs, h.lines) });
    return { id: h.id, number: h.number, title: h.title, status: h.status, items: h.lines.reduce((s, l) => s + l.quantity, 0), clashes: short.map(s => s.name),
      link: `/spaces/${h.entity.slug}/hires?hire=${h.id}`, pullSheet: `/spaces/${h.entity.slug}/warehouse?hire=${h.id}` };
  }));
  const subHires = hires.flatMap(h => h.subHires.map(s => ({ id: s.id, hire: h.number, what: s.description, quantity: s.quantity, from: s.supplier?.name ?? s.supplierName ?? null, status: s.status })));

  const crewNeeded = jobs.reduce((s, j) => s + j.places, 0) + plans.reduce((s, p) => s + planHeadcount(readPlan(p.content)), 0);
  const crewBooked = jobs.reduce((s, j) => s + j.offers.length, 0) + plans.reduce((s, p) => s + p.picks.filter(k => PICK_BOOKED.has(k.status)).length, 0);

  // Hotels: rooms on the production's Accommodation, and rooms on its crew bookings, grouped by hotel
  const hotels = new Map<string, { rooms: number; from: string; to: string }>();
  const addStay = (name: string, a: Date, b: Date) => {
    const h = hotels.get(name) ?? { rooms: 0, from: day(a), to: day(b) };
    h.rooms += 1; if (day(a) < h.from) h.from = day(a); if (day(b) > h.to) h.to = day(b);
    hotels.set(name, h);
  };
  for (const b of hotelBookings) addStay(b.hotel.name, b.checkIn, b.checkOut);
  for (const p of plans) for (const a of p.accommodations) for (const s of a.stays) addStay(a.hotelName, s.checkIn, s.checkOut);

  return {
    kit, subHires,
    crew: { needed: crewNeeded, booked: crewBooked, plans: plans.map(p => ({ id: p.id, name: p.name, status: p.status, link: `/crew/bookings/${p.id}` })) },
    hotels: [...hotels.entries()].map(([name, h]) => ({ name, ...h })).sort((a, b) => a.from.localeCompare(b.from)),
    haulage: moves.map(m => ({ id: m.id, at: m.departureAt, what: m.cargo, with: [m.haulageCompany, m.vehicleInfo].filter(Boolean).join(" · "), route: `${m.fromLocation} → ${m.toLocation}` })),
    power: cleanPower(safeJson(rec?.powerPlan ?? null, {})),
    passes: cleanPasses(safeJson(rec?.passes ?? null, {})),
    schedule: supplierSchedule(
      bookings.map(b => ({ what: b.what, supplier: b.supplier?.name ?? b.supplierName, arriveAt: b.arriveAt, leaveAt: b.leaveAt, cancelled: b.status === "cancelled" })),
      moves.map(m => ({ departureAt: m.departureAt, cargo: m.cargo, company: m.haulageCompany })),
    ),
  };
}
