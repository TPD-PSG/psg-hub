// Crew booking accommodation on the server (8 Dec 2026): the Accommodation section's data, saving a
// hotel with its people, and each person's own stays for the crew app, their link and their email.
import { prisma } from "@/lib/prisma";
import { readPlan } from "@/lib/crewPlanCore";
import { PICK_INCLUDE, pickName } from "@/lib/crewPicks";
import { accommodationTotals, nights, type MyStay } from "@/lib/crewStayCore";

const day = (d: Date) => d.toISOString().slice(0, 10);
const HOTEL_SELECT = { id: true, name: true, phone: true, address: true, city: true, postcode: true, vanParking: true } as const;
const joinAddress = (h: { address: string | null; city: string | null; postcode: string | null } | null) =>
  h ? [h.address?.replace(/\s*\n\s*/g, ", "), h.city, h.postcode].filter(Boolean).join(", ") || null : null;

/** The Accommodation section: each hotel with its people, who can stay, the hotels to pick from, and totals. */
export async function accommodationView(planId: number, content: string) {
  const plan = readPlan(content);
  const [blocks, picks, hotels] = await Promise.all([
    prisma.crewAccommodation.findMany({ where: { planId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { hotel: { select: HOTEL_SELECT }, stays: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } } }),
    prisma.crewPlanPick.findMany({ where: { planId, status: { notIn: ["declined", "released"] } }, include: PICK_INCLUDE, orderBy: { id: "asc" } }),
    prisma.hotel.findMany({ select: { id: true, name: true, city: true, postcode: true }, orderBy: { name: "asc" }, take: 3000 }),
  ]);
  const roleOf = (id: string) => plan.roles.find(r => r.id === id)?.role ?? "Crew";
  const people = picks.map(k => ({ pickId: k.id, name: pickName(k), role: roleOf(k.roleId), hotel: k.hotel }));
  const out = blocks.map(b => ({
    id: b.id, hotelId: b.hotelId, breakfast: b.breakfast, vanParking: b.vanParking, notes: b.notes, paidBy: b.paidBy,
    hotel: b.hotel ? { name: b.hotel.name, phone: b.hotel.phone, address: b.hotel.address, city: b.hotel.city, postcode: b.hotel.postcode } : { name: b.hotelName, phone: null, address: null, city: null, postcode: null },
    inDirectory: !!b.hotel,
    stays: b.stays.map(s => ({ id: s.id, pickId: s.pickId, checkIn: day(s.checkIn), checkOut: day(s.checkOut), bookingRef: s.bookingRef, ratePerNight: s.ratePerNight })),
  }));
  // The booking's dates, so a new stay starts sensibly: the night before the first day to the last day
  const dates = plan.days.map(d => d.date).filter((d): d is string => !!d).sort();
  return { blocks: out, people, hotels, totals: accommodationTotals(out), firstDay: dates[0] ?? null, lastDay: dates[dates.length - 1] ?? null };
}

/** Include this on a pick to have its stays for myStayViews (no rates). */
export const STAYS_INCLUDE = {
  orderBy: { checkIn: "asc" },
  select: { checkIn: true, checkOut: true, bookingRef: true, accommodation: { select: { hotelName: true, breakfast: true, vanParking: true, notes: true, hotel: { select: HOTEL_SELECT } } } },
} as const;
type StayRow = { checkIn: Date; checkOut: Date; bookingRef: string | null; accommodation: { hotelName: string; breakfast: boolean; vanParking: boolean; notes: string | null; hotel: { name: string; phone: string | null; address: string | null; city: string | null; postcode: string | null } | null } };

/** Someone's own stays as they see them: the crew app, their link and their email. */
export const myStayViews = (rows: StayRow[]): MyStay[] => rows.map(s => {
  const a = s.accommodation, ci = day(s.checkIn), co = day(s.checkOut);
  return { hotel: a.hotel?.name ?? a.hotelName, address: joinAddress(a.hotel), phone: a.hotel?.phone ?? null, checkIn: ci, checkOut: co, nights: nights(ci, co), ref: s.bookingRef, breakfast: a.breakfast, vanParking: a.vanParking, notes: a.notes };
});

/** Someone's own stays on a booking, loaded by their pick. */
export async function myStays(pickId: number): Promise<MyStay[]> {
  return myStayViews(await prisma.crewStay.findMany({ where: { pickId }, ...STAYS_INCLUDE }));
}

