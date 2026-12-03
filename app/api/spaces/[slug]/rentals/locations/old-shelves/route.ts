// Turn the shelves people typed on units (before set places) into places: POST { siteId, texts }
// makes a place in that site for each text and puts every unit with that text in it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad, text } from "@/lib/rentalAccess";
import { locationCode, placeText } from "@/lib/rentalStock";

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const site = await prisma.rentalSite.findFirst({ where: { id: Number(b.siteId) || 0, entityId: s.space.id, archived: false } });
  if (!site) return bad("Pick a site");
  const texts: string[] = Array.isArray(b.texts) ? b.texts.filter((t: unknown) => typeof t === "string" && t.trim()).slice(0, 300) : [];
  if (!texts.length) return bad("Pick at least one shelf");
  let places = 0, units = 0;
  for (const t of texts) {
    const name = text(t, 80);
    if (!name) continue;
    let l = await prisma.rentalLocation.findFirst({ where: { siteId: site.id, name } });
    if (!l) { l = await prisma.rentalLocation.create({ data: { siteId: site.id, name, code: `NEW-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` } }); l = await prisma.rentalLocation.update({ where: { id: l.id }, data: { code: locationCode(l.id) } }); places++; }
    const r = await prisma.rentalUnit.updateMany({ where: { product: { entityId: s.space.id }, locationId: null, location: t }, data: { locationId: l.id, location: placeText(site.name, l.name) } });
    units += r.count;
  }
  return NextResponse.json({ places, units });
}
