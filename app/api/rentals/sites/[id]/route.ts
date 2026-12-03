// One rental site: rename it, change its address, stop using it (archive) or bring it back.
// DELETE only for a site with nothing in it; otherwise archive.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad, text } from "@/lib/rentalAccess";
import { refreshPlaceText } from "@/lib/rentalStock";

const load = async (id: string) => prisma.rentalSite.findUnique({ where: { id: parseInt(id) || 0 } });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = await load((await params).id);
  if (!site) return notFound();
  const a = await staffForEntity(site.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const d: { name?: string; address?: string | null; archived?: boolean } = {};
  if ("name" in b) {
    const n = text(b.name, 80);
    if (!n) return bad("Give the site a name");
    if (await prisma.rentalSite.findFirst({ where: { entityId: site.entityId, name: n, id: { not: site.id } } })) return bad(`There's already a site called ${n}`, 409);
    d.name = n;
  }
  if ("address" in b) d.address = text(b.address, 300);
  if ("archived" in b) {
    d.archived = b.archived === true;
    if (d.archived && await prisma.rentalUnit.count({ where: { place: { siteId: site.id } } })) return bad("Move the kit out of this site's places first");
  }
  const out = await prisma.rentalSite.update({ where: { id: site.id }, data: d });
  if (d.name && d.name !== site.name) await refreshPlaceText({ siteId: site.id });
  return NextResponse.json(out);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const site = await load((await params).id);
  if (!site) return notFound();
  const a = await staffForEntity(site.entityId);
  if ("error" in a) return a.error;
  if (await prisma.rentalUnit.count({ where: { place: { siteId: site.id } } })) return bad("Move the kit out of this site's places first");
  if (await prisma.rentalCount.count({ where: { OR: [{ siteId: site.id }, { location: { siteId: site.id } }] } }) || await prisma.rentalCountScan.count({ where: { OR: [{ location: { siteId: site.id } }, { fromLocation: { siteId: site.id } }] } })) return bad("This site is in past stock counts, so it stays on record. Stop using it instead.");
  await prisma.rentalSite.delete({ where: { id: site.id } });
  return NextResponse.json({ deleted: true });
}
