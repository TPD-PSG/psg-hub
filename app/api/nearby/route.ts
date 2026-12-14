// What's near a place (14 Dec 2026): hotels, other venues and suppliers within so many miles, nearest
// first, for the hotels page and the "near a stop" map. GET ?postcode= or ?venueId= (&miles=, &kinds=
// hotels,venues,suppliers). PSG staff. Distances are as the crow flies, from postcodes.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { GEO_SELECT, placeAll, ukPostcodeOf } from "@/lib/placeGeo";
import { cleanPostcode, milesBetween } from "@/lib/geoCore";

export const dynamic = "force-dynamic";
const KINDS = ["hotels", "venues", "suppliers"] as const;

export async function GET(req: NextRequest) {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "For PSG staff" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const venueId = Number(sp.get("venueId")) || null;
  const venue = venueId ? await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true, name: true, postcode: true, address: true, city: true, country: true, ...GEO_SELECT } }) : null;
  if (venueId && !venue) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const typed = venue ? null : cleanPostcode(sp.get("postcode"));
  if (!venue && !typed) return NextResponse.json({ error: "Type a UK postcode" }, { status: 400 });
  const miles = Math.min(200, Math.max(1, Number(sp.get("miles")) || 15));
  const kinds = (sp.get("kinds") ?? KINDS.join(",")).split(",").filter((k): k is (typeof KINDS)[number] => (KINDS as readonly string[]).includes(k));

  const [hotels, venues, suppliers] = await Promise.all([
    kinds.includes("hotels") ? prisma.hotel.findMany({ select: { id: true, name: true, city: true, address: true, postcode: true, phone: true, stars: true, teamRating: true, teamNote: true, vanParking: true, ...GEO_SELECT }, take: 5000 }) : [],
    kinds.includes("venues") ? prisma.venue.findMany({ where: venue ? { id: { not: venue.id } } : {}, select: { id: true, name: true, city: true, address: true, postcode: true, country: true, ...GEO_SELECT }, take: 5000 }) : [],
    kinds.includes("suppliers") ? prisma.supplier.findMany({ select: { id: true, name: true, category: true, address: true, phone: true, ...GEO_SELECT }, take: 5000 }) : [],
  ]);
  // Anywhere in the world (14 Dec 2026): saved positions, UK postcodes, then Google by address
  const { at, postcodes } = await placeAll([
    ...(venue ? [{ kind: "venue" as const, ...venue }] : []),
    ...hotels.map(h => ({ kind: "hotel" as const, ...h })),
    ...venues.map(v => ({ kind: "venue" as const, ...v })),
    ...suppliers.map(x => ({ kind: "supplier" as const, ...x })),
  ], typed ? [typed] : []);
  const centre = venue ? at.get(`venue${venue.id}`) : postcodes.get(typed!);
  if (!centre) return NextResponse.json({ error: venue ? `Couldn't find where ${venue.name} is yet: add its postcode or address` : `Couldn't find where ${typed} is` }, { status: 400 });
  const near = (key: string, pc: string | null) => { const ll = at.get(key); return ll ? { ...ll, postcode: pc ?? "", miles: Math.round(milesBetween(centre, ll) * 10) / 10 } : null; };
  type Item = { kind: "hotel" | "venue" | "supplier"; id: number; name: string; sub: string | null; phone?: string | null; postcode: string; lat: number; lng: number; miles: number; stars?: number | null; teamRating?: number | null; teamNote?: string | null; vanParking?: boolean | null };
  const items: Item[] = [];
  for (const h of hotels) { const n = near(`hotel${h.id}`, ukPostcodeOf(h) ?? h.postcode); if (n && n.miles <= miles) items.push({ kind: "hotel", id: h.id, name: h.name, sub: h.city, phone: h.phone, stars: h.stars, teamRating: h.teamRating, teamNote: h.teamNote, vanParking: h.vanParking, ...n }); }
  for (const v of venues) { const n = near(`venue${v.id}`, ukPostcodeOf(v) ?? v.postcode); if (n && n.miles <= miles) items.push({ kind: "venue", id: v.id, name: v.name, sub: v.city, ...n }); }
  for (const x of suppliers) { const n = near(`supplier${x.id}`, ukPostcodeOf(x)); if (n && n.miles <= miles) items.push({ kind: "supplier", id: x.id, name: x.name, sub: x.category, phone: x.phone, ...n }); }
  items.sort((a, b) => a.miles - b.miles);
  const from = venue ? ukPostcodeOf(venue) ?? venue.postcode ?? venue.city ?? "" : typed!;
  return NextResponse.json({ from: { postcode: from, name: venue?.name ?? from, ...centre }, miles, items: items.slice(0, 300) });
}
