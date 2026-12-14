// What's near a place (14 Dec 2026): hotels, other venues and suppliers within so many miles, nearest
// first, for the hotels page and the "near a stop" map. GET ?postcode= or ?venueId= (&miles=, &kinds=
// hotels,venues,suppliers). PSG staff. Distances are as the crow flies, from postcodes.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { whereAre } from "@/lib/geo";
import { cleanPostcode, milesBetween, postcodeIn } from "@/lib/geoCore";

export const dynamic = "force-dynamic";
const KINDS = ["hotels", "venues", "suppliers"] as const;

export async function GET(req: NextRequest) {
  const role = ((await auth())?.user as { role?: string } | undefined)?.role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "For PSG staff" }, { status: 403 });
  const sp = req.nextUrl.searchParams;
  const venueId = Number(sp.get("venueId")) || null;
  const venue = venueId ? await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true, name: true, postcode: true, address: true, city: true } }) : null;
  if (venueId && !venue) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const from = venue ? cleanPostcode(venue.postcode) ?? postcodeIn(venue.address) : cleanPostcode(sp.get("postcode"));
  if (!from) return NextResponse.json({ error: venue ? `${venue.name} has no postcode yet: add it on the venue` : "Type a UK postcode" }, { status: 400 });
  const miles = Math.min(200, Math.max(1, Number(sp.get("miles")) || 15));
  const kinds = (sp.get("kinds") ?? KINDS.join(",")).split(",").filter((k): k is (typeof KINDS)[number] => (KINDS as readonly string[]).includes(k));

  const [hotels, venues, suppliers] = await Promise.all([
    kinds.includes("hotels") ? prisma.hotel.findMany({ where: { postcode: { not: null } }, select: { id: true, name: true, city: true, address: true, postcode: true, phone: true, stars: true, teamRating: true, teamNote: true, vanParking: true }, take: 5000 }) : [],
    kinds.includes("venues") ? prisma.venue.findMany({ where: { OR: [{ postcode: { not: null } }, { address: { not: null } }], ...(venue ? { id: { not: venue.id } } : {}) }, select: { id: true, name: true, city: true, address: true, postcode: true }, take: 5000 }) : [],
    kinds.includes("suppliers") ? prisma.supplier.findMany({ where: { address: { not: null } }, select: { id: true, name: true, category: true, address: true, phone: true }, take: 5000 }) : [],
  ]);
  const pcOf = new Map<string, string | null>();
  for (const h of hotels) pcOf.set(`h${h.id}`, cleanPostcode(h.postcode) ?? postcodeIn(h.address));
  for (const v of venues) pcOf.set(`v${v.id}`, cleanPostcode(v.postcode) ?? postcodeIn(v.address));
  for (const s of suppliers) pcOf.set(`s${s.id}`, postcodeIn(s.address));
  const geo = await whereAre([from, ...pcOf.values()]);
  const centre = geo.get(from);
  if (!centre) return NextResponse.json({ error: `Couldn't find where ${from} is` }, { status: 400 });
  const near = (key: string) => { const pc = pcOf.get(key); const ll = pc ? geo.get(pc) : undefined; return ll ? { ...ll, postcode: pc!, miles: Math.round(milesBetween(centre, ll) * 10) / 10 } : null; };
  type Item = { kind: "hotel" | "venue" | "supplier"; id: number; name: string; sub: string | null; phone?: string | null; postcode: string; lat: number; lng: number; miles: number; stars?: number | null; teamRating?: number | null; teamNote?: string | null; vanParking?: boolean | null };
  const items: Item[] = [];
  for (const h of hotels) { const n = near(`h${h.id}`); if (n && n.miles <= miles) items.push({ kind: "hotel", id: h.id, name: h.name, sub: h.city, phone: h.phone, stars: h.stars, teamRating: h.teamRating, teamNote: h.teamNote, vanParking: h.vanParking, ...n }); }
  for (const v of venues) { const n = near(`v${v.id}`); if (n && n.miles <= miles) items.push({ kind: "venue", id: v.id, name: v.name, sub: v.city, ...n }); }
  for (const s of suppliers) { const n = near(`s${s.id}`); if (n && n.miles <= miles) items.push({ kind: "supplier", id: s.id, name: s.name, sub: s.category, phone: s.phone, ...n }); }
  items.sort((a, b) => a.miles - b.miles);
  return NextResponse.json({ from: { postcode: from, name: venue?.name ?? from, ...centre }, miles, items: items.slice(0, 300) });
}
