// One unit: its barcode, serial, status (available, in repair, lost, retired), its place (or typed shelf), and the case it's packed in.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { unitFields } from "@/lib/rentalFields";
import { cleanBarcode } from "@/lib/rentals";
import { findPlace, placeText } from "@/lib/rentalStock";

const load = (id: number) => prisma.rentalUnit.findUnique({ where: { id }, select: { id: true, product: { select: { entityId: true, isCase: true } } } });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await load(parseInt((await params).id));
  if (!u) return notFound();
  const a = await staffForEntity(u.product.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const f = unitFields(b);
  if ("error" in f) return bad(f.error);
  if (f.data.barcode && await prisma.rentalUnit.findFirst({ where: { barcode: f.data.barcode as string, id: { not: u.id } } })) return bad(`${f.data.barcode} is already on another unit`, 409);
  // Packing into a case: { case: "<case barcode>" } or { containerId }, null to unpack
  if ("case" in b || "containerId" in b) {
    const want = "case" in b ? (b.case ? cleanBarcode(b.case) : null) : b.containerId == null ? null : Number(b.containerId);
    if (want === null || want === "") f.data.containerId = null;
    else {
      const c = await prisma.rentalUnit.findFirst({ where: typeof want === "number" ? { id: want } : { barcode: want }, select: { id: true, containerId: true, product: { select: { entityId: true, isCase: true } } } });
      if (!c || c.product.entityId !== u.product.entityId) return bad("No case with that barcode here");
      if (!c.product.isCase) return bad("That barcode isn't a case: mark its product as a case first");
      if (c.id === u.id) return bad("A case can't go inside itself");
      // No loops: the case mustn't sit (however deep) inside this unit
      for (let up = c.containerId, n = 0; up && n < 20; n++) {
        if (up === u.id) return bad("That case is packed inside this one");
        up = (await prisma.rentalUnit.findUnique({ where: { id: up }, select: { containerId: true } }))?.containerId ?? null;
      }
      f.data.containerId = c.id;
    }
  }
  // Its place: { locationId } (null takes it off any place). Typing a shelf as text takes it off its place.
  if ("locationId" in b) {
    if (b.locationId == null || b.locationId === "") { f.data.locationId = null; f.data.location = null; }
    else {
      const p = await findPlace(u.product.entityId, Number(b.locationId));
      if (!p) return bad("Pick a place that's in use");
      f.data.locationId = p.id; f.data.location = placeText(p.site.name, p.name);
    }
  } else if ("location" in f.data) f.data.locationId = null;
  return NextResponse.json(await prisma.rentalUnit.update({ where: { id: u.id }, data: f.data }));
}

/** Only for units added by mistake; anything real is marked retired or lost instead. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await load(parseInt((await params).id));
  if (!u) return notFound();
  const a = await staffForEntity(u.product.entityId);
  if ("error" in a) return a.error;
  if (await prisma.rentalHireUnit.count({ where: { unitId: u.id } })) return bad("This unit has been out on hires, so it stays on record. Mark it retired or lost instead.");
  // Round 4 audit: nor if it has safety checks, repairs or stock counts on record
  const [checks, repairs, scans] = await Promise.all([prisma.rentalCheckRecord.count({ where: { unitId: u.id } }), prisma.rentalRepair.count({ where: { unitId: u.id } }), prisma.rentalCountScan.count({ where: { unitId: u.id } })]);
  if (checks || repairs || scans) return bad("This unit has checks, repairs or stock counts on record, so it stays. Mark it retired or lost instead.");
  await prisma.rentalUnit.updateMany({ where: { containerId: u.id }, data: { containerId: null } });
  await prisma.rentalUnit.delete({ where: { id: u.id } });
  return NextResponse.json({ deleted: true });
}
