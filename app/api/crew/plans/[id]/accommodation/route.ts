// Crew booking accommodation (8 Dec 2026, like TeamTrack): GET the hotels on a booking with their
// people; POST adds a hotel, picked from the shared Hotels directory (hotelId) or new (hotel: {...},
// saved to the directory). The proxy lets only the Crew area write here (Productions can look).
import { geoFields } from "@/lib/placeGeo"; // map positions worldwide, 14 Dec 2026
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { crewUser } from "@/lib/crewPeople";
import { findPlan } from "@/lib/crewPicks";
import { cleanHotel } from "@/lib/crewStayCore";
import { isPlaceId } from "@/lib/googlePlacesCore";
import { accommodationView } from "@/lib/crewStays";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...(await accommodationView(p.id, p.content)), canEdit: u.canEdit });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "Only people with the Crew area can change this" }, { status: 403 });
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  let hotel: { id: number; name: string; vanParking: boolean | null };
  const hotelId = Number(b.hotelId);
  if (Number.isInteger(hotelId) && hotelId > 0) {
    const h = await prisma.hotel.findUnique({ where: { id: hotelId }, select: { id: true, name: true, vanParking: true } });
    if (!h) return NextResponse.json({ error: "That hotel isn't in the Hotels directory" }, { status: 400 });
    hotel = h;
  } else {
    const f = cleanHotel(b.hotel);
    if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
    // Found on Google (8 Dec 2026): the directory's copy if it's already there, else saved with its place id
    const placeId = (b.hotel as { googlePlaceId?: unknown } | null)?.googlePlaceId;
    const known = isPlaceId(placeId) ? await prisma.hotel.findUnique({ where: { googlePlaceId: placeId }, select: { id: true, name: true, vanParking: true } }) : null;
    hotel = known ?? await prisma.hotel.create({ data: { ...f, ...geoFields((b.hotel ?? {}) as Record<string, unknown>), googlePlaceId: isPlaceId(placeId) ? placeId : null }, select: { id: true, name: true, vanParking: true } });
  }
  const last = await prisma.crewAccommodation.findFirst({ where: { planId: p.id }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const made = await prisma.crewAccommodation.create({ data: { planId: p.id, hotelId: hotel.id, hotelName: hotel.name, vanParking: hotel.vanParking ?? false, sortOrder: (last?.sortOrder ?? -1) + 1 } });
  return NextResponse.json({ ...(await accommodationView(p.id, p.content)), canEdit: true, added: made.id }, { status: 201 });
}
