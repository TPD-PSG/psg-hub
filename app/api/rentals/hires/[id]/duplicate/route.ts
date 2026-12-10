// Duplicate a hire (3 Dec 2026): a new quote with the same client, kit, charges, sections, crew needed
// and terms, moved to new dates if given (sections' own dates and crew days move with it). What
// happened on the old one stays there: no scans, bookings, sub-hires, Finance flags, PO or versions.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad, text, parseDay } from "@/lib/rentalAccess";
import { HIRE_INCLUDE, hireOut } from "@/lib/rentalHires";
import { nextHireNumber, hireNumberPrefix, quoteValidDays } from "@/lib/rentals";
import { crewNumbersUsed } from "@/lib/crewNumbers";
import { syncCostCharge } from "@/lib/hireCostsServer";
import { londonToday } from "@/lib/today";

const DAY = 86_400_000;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const was = await prisma.rentalHire.findUnique({ where: { id: parseInt((await params).id) }, include: { sections: { orderBy: { sortOrder: "asc" } }, lines: { orderBy: { sortOrder: "asc" } }, charges: { where: { costId: null, OR: [{ crewJobId: null }, { crewRole: { not: null } }] }, orderBy: { sortOrder: "asc" } }, costs: { orderBy: { sortOrder: "asc" } }, crewJobs: { include: { charge: { select: { crewRole: true } } } } } });
  if (!was) return notFound();
  const a = await staffForEntity(was.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const title = b.title === undefined ? `${was.title} (copy)`.slice(0, 160) : text(b.title, 160);
  if (!title) return bad("Give the hire a name");
  let shift = 0;
  if (b.outDate != null && b.outDate !== "") {
    const d = parseDay(b.outDate);
    if (!d) return bad("Give the date the kit goes out");
    shift = Math.round((d.getTime() - was.outDate.getTime()) / DAY) * DAY;
  }
  const move = <T extends Date | null>(d: T): T => (d ? (new Date(d.getTime() + shift) as T) : d);
  const today = new Date(londonToday());
  const outDate = move(was.outDate), year = outDate.getUTCFullYear();
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = was.kind === "crew" ? await crewNumbersUsed(year) : (await prisma.rentalHire.findMany({ where: { number: { startsWith: hireNumberPrefix(year) } }, select: { number: true } })).map(h => h.number);
    let id: number;
    try {
      id = (await prisma.rentalHire.create({ data: {
        entityId: was.entityId, number: nextHireNumber(year, existing, was.kind), title, status: "quote", copiedFrom: was.number, createdById: a.user.userId,
        clientId: was.clientId, clientName: was.clientName, clientEmail: was.clientEmail, clientAddress: was.clientAddress, productionId: was.productionId,
        outDate, returnDate: move(was.returnDate), notes: was.notes,
        chargeDays: was.chargeDays, chargeWeeks: was.chargeWeeks, rateBasis: was.rateBasis, discountPct: was.discountPct, vatRate: was.vatRate, paymentTerms: was.paymentTerms,
        delivery: was.delivery, deliveryTo: was.deliveryTo, terms: was.terms, pdfDetail: was.pdfDetail, kind: was.kind,
        validUntil: was.validUntil ? new Date(today.getTime() + quoteValidDays(was.kind) * DAY) : null, // fresh: 3 days for a crew job, 14 for kit
      }, select: { id: true } })).id;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // number taken at the same moment: try the next
      continue;
    }
    const sec = new Map<number, number>();
    for (const s of was.sections) sec.set(s.id, (await prisma.rentalHireSection.create({ data: { hireId: id, name: s.name, outDate: move(s.outDate), returnDate: move(s.returnDate), chargeDays: s.chargeDays, chargeWeeks: s.chargeWeeks, sortOrder: s.sortOrder } })).id);
    const inSec = (sid: number | null) => (sid == null ? null : sec.get(sid) ?? null);
    if (was.lines.length) await prisma.rentalHireLine.createMany({ data: was.lines.map(l => ({ hireId: id, productId: l.productId, quantity: l.quantity, dayRate: l.dayRate, weekRate: l.weekRate, unitPrice: l.unitPrice, discountPct: l.discountPct, rateBasis: l.rateBasis, note: l.note, sortOrder: l.sortOrder, accessoryOf: l.accessoryOf, sectionId: inSec(l.sectionId) })) });
    // Crew lines come back as crew lines on the new quote (they become jobs again when it's confirmed)
    if (was.charges.length) await prisma.rentalHireCharge.createMany({ data: was.charges.map(c => ({ hireId: id, description: c.description, quantity: c.quantity, unitPrice: c.unitPrice, unitCost: c.unitCost, sortOrder: c.sortOrder, sectionId: inSec(c.sectionId), crewRole: c.crewRole, crewPeople: c.crewPeople, crewDays: c.crewDays,
      crewStart: c.crewStart, crewEnd: c.crewEnd, crewUnit: c.crewUnit, crewDayUnits: c.crewDayUnits, crewActivity: c.crewActivity, crewDate: move(c.crewDate) })) });
    // The other crew needed, with no one offered or booked yet (their charges come back as people are booked)
    const jobs = was.crewJobs.filter(j => !j.charge?.crewRole);
    if (jobs.length) await prisma.crewJob.createMany({ data: jobs.map(j => ({
      hireId: id, role: j.role, date: move(j.date), callTime: j.callTime, endTime: j.endTime, places: j.places, payRate: j.payRate, payUnit: j.payUnit,
      hours: j.hours, chargeRate: j.chargeRate, location: j.location, notes: j.notes, sectionId: inSec(j.sectionId), createdById: a.user.userId,
    })) });
    // Travel and stay come across to book again (on the moved dates), with no booking refs or Finance flags
    for (const c of was.costs) {
      const copy = await prisma.rentalHireCost.create({ data: {
        hireId: id, sectionId: inSec(c.sectionId), kind: c.kind, what: c.what, description: c.description, crewId: c.crewId, who: c.who, hotelId: c.hotelId,
        date: move(c.date), endDate: move(c.endDate), quantity: c.quantity, unitCost: c.unitCost, unitPrice: c.unitPrice, supplierName: c.supplierName,
        status: "needed", notes: c.notes, sortOrder: c.sortOrder,
      } });
      await syncCostCharge(copy.id);
    }
    return NextResponse.json(await hireOut((await prisma.rentalHire.findUnique({ where: { id }, include: HIRE_INCLUDE }))!), { status: 201 });
  }
  return bad("Couldn't number the hire; try again", 409);
}
