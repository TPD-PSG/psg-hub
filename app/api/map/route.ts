// The map (14 Dec 2026): every venue, supplier and hotel the Hub can place, from their postcodes.
// PSG staff. Places without a postcode are counted so the page can say how many are missing.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { whereAre } from "@/lib/geo";
import { cleanPostcode, postcodeIn } from "@/lib/geoCore";
import { WORKSHOP_POSTCODE, materialTypesOf } from "@/lib/workshopMaterialsCore";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // the first visit looks up every postcode (100 at a time), then they're kept

export async function GET() {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "For PSG staff" }, { status: 403 });
  const [venues, suppliers, hotels] = await Promise.all([
    prisma.venue.findMany({ select: { id: true, name: true, city: true, address: true, postcode: true, type: true, capacity: true }, take: 5000 }),
    prisma.supplier.findMany({ select: { id: true, name: true, category: true, address: true, phone: true, materialTypes: true, preferred: true }, take: 5000 }),
    prisma.hotel.findMany({ select: { id: true, name: true, city: true, address: true, postcode: true, phone: true, stars: true, teamRating: true, vanParking: true }, take: 5000 }),
  ]);
  const pcV = venues.map(v => cleanPostcode(v.postcode) ?? postcodeIn(v.address));
  const pcS = suppliers.map(s => postcodeIn(s.address));
  const pcH = hotels.map(h => cleanPostcode(h.postcode) ?? postcodeIn(h.address));
  const geo = await whereAre([WORKSHOP_POSTCODE, ...pcV, ...pcS, ...pcH]);
  type Pt = { kind: "venue" | "supplier" | "hotel"; id: number; name: string; sub: string | null; tag: string; postcode: string; lat: number; lng: number; phone?: string | null; extra?: string | null };
  const points: Pt[] = [];
  let missing = 0;
  const put = (pc: string | null, p: Omit<Pt, "lat" | "lng" | "postcode">) => { const ll = pc ? geo.get(pc) : undefined; if (ll && pc) points.push({ ...p, postcode: pc, ...ll }); else missing++; };
  venues.forEach((v, i) => put(pcV[i], { kind: "venue", id: v.id, name: v.name, sub: v.city, tag: v.type || "venue", extra: v.capacity ? `${v.capacity.toLocaleString("en-GB")} seats` : null }));
  suppliers.forEach((s, i) => put(pcS[i], { kind: "supplier", id: s.id, name: s.name, sub: materialTypesOf(s.materialTypes).join(", ") || null, tag: s.category, phone: s.phone, extra: s.preferred ? "Preferred" : null }));
  hotels.forEach((h, i) => put(pcH[i], { kind: "hotel", id: h.id, name: h.name, sub: h.city, tag: "hotel", phone: h.phone, extra: [h.stars ? `${h.stars}★` : null, h.teamRating ? `our rating ${h.teamRating}/5` : null, h.vanParking ? "van parking" : null].filter(Boolean).join(" · ") || null }));
  const base = geo.get(WORKSHOP_POSTCODE);
  return NextResponse.json({ base: base ? { name: "PSG and The Workshop Stoke", postcode: WORKSHOP_POSTCODE, ...base } : null, points, missing });
}
