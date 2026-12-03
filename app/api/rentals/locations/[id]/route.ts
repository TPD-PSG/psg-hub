// One place in a rental site (a bay or shelf): rename it, stop using it or bring it back.
// DELETE only for a place with nothing in it and no counts; otherwise archive.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad, text } from "@/lib/rentalAccess";
import { refreshPlaceText } from "@/lib/rentalStock";

const load = async (id: string) => prisma.rentalLocation.findUnique({ where: { id: parseInt(id) || 0 }, include: { site: { select: { entityId: true } } } });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const l = await load((await params).id);
  if (!l) return notFound();
  const a = await staffForEntity(l.site.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const d: { name?: string; archived?: boolean } = {};
  if ("name" in b) {
    const n = text(b.name, 80);
    if (!n) return bad("Give the place a name");
    if (await prisma.rentalLocation.findFirst({ where: { siteId: l.siteId, name: n, id: { not: l.id } } })) return bad(`This site already has ${n}`, 409);
    d.name = n;
  }
  if ("archived" in b) {
    d.archived = b.archived === true;
    if (d.archived && await prisma.rentalUnit.count({ where: { locationId: l.id } })) return bad("Move the kit out of this place first");
  }
  const out = await prisma.rentalLocation.update({ where: { id: l.id }, data: d });
  if (d.name && d.name !== l.name) await refreshPlaceText({ locationId: l.id });
  return NextResponse.json(out);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const l = await load((await params).id);
  if (!l) return notFound();
  const a = await staffForEntity(l.site.entityId);
  if ("error" in a) return a.error;
  if (await prisma.rentalUnit.count({ where: { locationId: l.id } })) return bad("Move the kit out of this place first");
  if (await prisma.rentalCount.count({ where: { locationId: l.id } }) || await prisma.rentalCountScan.count({ where: { OR: [{ locationId: l.id }, { fromLocationId: l.id }] } })) return bad("This place is in past stock counts, so it stays on record. Stop using it instead.");
  await prisma.rentalLocation.delete({ where: { id: l.id } });
  return NextResponse.json({ deleted: true });
}
