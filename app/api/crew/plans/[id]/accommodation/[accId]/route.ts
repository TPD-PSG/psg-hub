// One hotel on a crew booking (8 Dec 2026). PUT saves it: the hotel's details (kept in the shared
// Hotels directory, so the next booking has them), breakfast, van parking, notes, who pays, and the
// people staying (the list replaces what was there). Anyone with a stay is marked "Hotel booked by us"
// on Pick people. DELETE removes the hotel from this booking (the directory keeps it).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { findPlan } from "@/lib/crewPicks";
import { cleanHotel, cleanStay, isPaidBy, type StayIn } from "@/lib/crewStayCore";
import { accommodationView } from "@/lib/crewStays";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; accId: string }> };

async function load(ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return { error: u.error };
  if (!u.canEdit) return { error: NextResponse.json({ error: "Only people with the Crew area can change this" }, { status: 403 }) };
  const p = await findPlan(ctx);
  const accId = Number((await ctx.params).accId);
  const a = p && Number.isInteger(accId) ? await prisma.crewAccommodation.findFirst({ where: { id: accId, planId: p.id } }) : null;
  if (!p || !a) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  return { p, a };
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const l = await load(ctx);
  if ("error" in l) return l.error;
  const { p, a } = l;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const h = cleanHotel(b.hotel);
  if ("error" in h) return NextResponse.json({ error: h.error }, { status: 400 });
  if (b.paidBy != null && b.paidBy !== "" && !isPaidBy(b.paidBy)) return NextResponse.json({ error: "Who pays: us or the client" }, { status: 400 });
  const pickIds = (await prisma.crewPlanPick.findMany({ where: { planId: p.id }, select: { id: true } })).map(k => k.id);
  const raw = Array.isArray(b.stays) ? b.stays : [];
  if (raw.length > 200) return NextResponse.json({ error: "200 people at most on one hotel" }, { status: 400 });
  const stays: StayIn[] = [];
  for (const [i, s] of raw.entries()) {
    const c = cleanStay(s, pickIds);
    if ("error" in c) return NextResponse.json({ error: `Row ${i + 1}: ${c.error}` }, { status: 400 });
    stays.push(c);
  }
  const vanParking = b.vanParking === true;
  let hotelId = a.hotelId;
  await prisma.$transaction(async tx => {
    // The directory keeps the hotel's own details (shared with productions); a deleted one is made again
    if (hotelId) await tx.hotel.update({ where: { id: hotelId }, data: { ...h, vanParking } });
    else hotelId = (await tx.hotel.create({ data: { ...h, vanParking }, select: { id: true } })).id;
    await tx.crewAccommodation.update({ where: { id: a.id }, data: {
      hotelId, hotelName: h.name, breakfast: b.breakfast === true, vanParking,
      notes: typeof b.notes === "string" && b.notes.trim() ? b.notes.trim().slice(0, 2000) : null, paidBy: isPaidBy(b.paidBy) ? b.paidBy : null,
    } });
    await tx.crewStay.deleteMany({ where: { accommodationId: a.id } });
    if (stays.length) await tx.crewStay.createMany({ data: stays.map((s, i) => ({
      accommodationId: a.id, pickId: s.pickId, checkIn: new Date(`${s.checkIn}T00:00:00Z`), checkOut: new Date(`${s.checkOut}T00:00:00Z`), bookingRef: s.bookingRef, ratePerNight: s.ratePerNight, sortOrder: i,
    })) });
    const staying = [...new Set(stays.map(s => s.pickId))];
    if (staying.length) await tx.crewPlanPick.updateMany({ where: { id: { in: staying }, hotel: { not: "booked" } }, data: { hotel: "booked" } });
  });
  return NextResponse.json({ ...(await accommodationView(p.id, p.content)), canEdit: true });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const l = await load(ctx);
  if ("error" in l) return l.error;
  await prisma.crewAccommodation.delete({ where: { id: l.a.id } });
  return NextResponse.json({ ...(await accommodationView(l.p.id, l.p.content)), canEdit: true });
}
