// The map (14 Dec 2026): every venue, supplier and hotel the Hub can place, anywhere in the world.
// PSG staff. Places it can't place are counted so the page can say how many are missing.
// 15 Dec 2026, Toby: a venue's dot lists the shows coming to it (tour dates and shows sitting there).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { GEO_SELECT, placeAll, ukPostcodeOf } from "@/lib/placeGeo";
import { WORKSHOP_POSTCODE, materialTypesOf } from "@/lib/workshopMaterialsCore";
import { londonToday } from "@/lib/today";
import { comingShows } from "@/lib/geoCore";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // the first visit looks up every postcode (100 at a time), then they're kept

export async function GET() {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "For PSG staff" }, { status: 403 });
  const [venues, suppliers, hotels] = await Promise.all([
    prisma.venue.findMany({ select: { id: true, name: true, city: true, address: true, postcode: true, country: true, type: true, capacity: true, ...GEO_SELECT }, take: 5000 }),
    prisma.supplier.findMany({ select: { id: true, name: true, category: true, address: true, phone: true, materialTypes: true, preferred: true, ...GEO_SELECT }, take: 5000 }),
    prisma.hotel.findMany({ select: { id: true, name: true, city: true, address: true, postcode: true, phone: true, stars: true, teamRating: true, vanParking: true, ...GEO_SELECT }, take: 5000 }),
  ]);
  // Anywhere in the world (14 Dec 2026): saved positions, UK postcodes, then Google by address
  const { at, postcodes: geo } = await placeAll([
    ...venues.map(v => ({ kind: "venue" as const, ...v })),
    ...suppliers.map(s => ({ kind: "supplier" as const, ...s })),
    ...hotels.map(h => ({ kind: "hotel" as const, ...h })),
  ], [WORKSHOP_POSTCODE]);
  // Shows coming to each venue: its tour dates, and shows in it, that haven't finished yet. Read whole and
  // filtered here (15 Dec 2026: the database filter left out most of Curious Incident's dated stops)
  const today = londonToday();
  const over = (...ds: (Date | null)[]) => { const end = ds.find(d => d); return !!end && end.toISOString().slice(0, 10) < today; };
  const [stops, sitting] = await Promise.all([
    prisma.tourStop.findMany({ select: { venueId: true, performanceStart: true, performanceEnd: true, startDate: true, endDate: true, production: { select: { id: true, name: true, archived: true } } } }),
    prisma.production.findMany({ where: { archived: false, isTour: false, venueId: { not: null } }, select: { id: true, name: true, venueId: true, startDate: true, endDate: true } }),
  ]);
  const shows = comingShows([
    ...stops.filter(t => !t.production.archived && !over(t.performanceEnd, t.endDate)).map(t => ({ venueId: t.venueId, id: t.production.id, name: t.production.name, from: t.performanceStart ?? t.startDate, to: t.performanceEnd ?? t.endDate })),
    ...sitting.filter(p => !over(p.endDate)).map(p => ({ venueId: p.venueId!, id: p.id, name: p.name, from: p.startDate, to: p.endDate })),
  ]);
  type Pt = { kind: "venue" | "supplier" | "hotel"; id: number; name: string; sub: string | null; tag: string; postcode: string; lat: number; lng: number; phone?: string | null; extra?: string | null; shows?: { id: number; name: string; from: string | null; to: string | null }[] };
  const points: Pt[] = [];
  let missing = 0;
  const put = (pc: string | null, p: Omit<Pt, "lat" | "lng" | "postcode">) => { const ll = at.get(`${p.kind}${p.id}`); if (ll) points.push({ ...p, postcode: pc ?? "", ...ll }); else missing++; };
  venues.forEach(v => put(ukPostcodeOf(v) ?? v.postcode, { kind: "venue", id: v.id, name: v.name, sub: v.city, tag: v.type || "venue", extra: v.capacity ? `${v.capacity.toLocaleString("en-GB")} seats` : null, shows: shows.get(v.id) ?? [] }));
  suppliers.forEach(s => put(ukPostcodeOf(s), { kind: "supplier", id: s.id, name: s.name, sub: materialTypesOf(s.materialTypes).join(", ") || null, tag: s.category, phone: s.phone, extra: s.preferred ? "Preferred" : null }));
  hotels.forEach(h => put(ukPostcodeOf(h) ?? h.postcode, { kind: "hotel", id: h.id, name: h.name, sub: h.city, tag: "hotel", phone: h.phone, extra: [h.stars ? `${h.stars}★` : null, h.teamRating ? `our rating ${h.teamRating}/5` : null, h.vanParking ? "van parking" : null].filter(Boolean).join(" · ") || null }));
  const base = geo.get(WORKSHOP_POSTCODE);
  return NextResponse.json({ base: base ? { name: "PSG and The Workshop Stoke", postcode: WORKSHOP_POSTCODE, ...base } : null, points, missing });
}
