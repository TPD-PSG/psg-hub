// A rentals space's sites and the set places in each (stock locations, 3 Dec 2026).
// GET: sites with their places and how many units sit in each, plus old typed shelves not yet
// given a place. POST { name, address } adds a site; POST { siteId, names } adds places (one a line).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad, text } from "@/lib/rentalAccess";
import { locationCode } from "@/lib/rentalStock";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const sites = await prisma.rentalSite.findMany({
    where: { entityId: s.space.id }, orderBy: [{ archived: "asc" }, { name: "asc" }],
    include: { locations: { orderBy: [{ archived: "asc" }, { name: "asc" }], select: { id: true, name: true, code: true, archived: true, _count: { select: { units: true } } } } },
  });
  const old = await prisma.rentalUnit.groupBy({ by: ["location"], where: { product: { entityId: s.space.id }, locationId: null, location: { not: null } }, _count: true });
  const noPlace = await prisma.rentalUnit.count({ where: { product: { entityId: s.space.id }, locationId: null, status: { notIn: ["lost", "retired"] } } });
  return NextResponse.json({
    sites: sites.map(x => ({ id: x.id, name: x.name, address: x.address, archived: x.archived, locations: x.locations.map(l => ({ id: l.id, name: l.name, code: l.code, archived: l.archived, units: l._count.units })) })),
    oldShelves: old.filter(o => o.location).map(o => ({ text: o.location as string, units: o._count })).sort((a, b) => a.text.localeCompare(b.text)),
    noPlace,
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  if (b.siteId == null) {
    const name = text(b.name, 80);
    if (!name) return bad("Give the site a name");
    if (await prisma.rentalSite.findFirst({ where: { entityId: s.space.id, name } })) return bad(`There's already a site called ${name}`, 409);
    const site = await prisma.rentalSite.create({ data: { entityId: s.space.id, name, address: text(b.address, 300) } });
    return NextResponse.json(site, { status: 201 });
  }
  const site = await prisma.rentalSite.findFirst({ where: { id: Number(b.siteId) || 0, entityId: s.space.id } });
  if (!site) return bad("Pick a site");
  const raw = Array.isArray(b.names) ? b.names : typeof b.names === "string" ? b.names.split(/\n+/) : [];
  const names = [...new Set(raw.map((n: unknown) => text(n, 80)).filter(Boolean) as string[])];
  if (!names.length) return bad("Give at least one place, one a line (e.g. Bay A · Shelf 1)");
  if (names.length > 300) return bad("Add up to 300 places at a time");
  const taken = new Set((await prisma.rentalLocation.findMany({ where: { siteId: site.id, name: { in: names } }, select: { name: true } })).map(l => l.name));
  const made = [];
  for (const name of names.filter(n => !taken.has(n))) {
    const l = await prisma.rentalLocation.create({ data: { siteId: site.id, name, code: `NEW-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` } });
    made.push(await prisma.rentalLocation.update({ where: { id: l.id }, data: { code: locationCode(l.id) } }));
  }
  return NextResponse.json({ added: made, skipped: [...taken] }, { status: 201 });
}
