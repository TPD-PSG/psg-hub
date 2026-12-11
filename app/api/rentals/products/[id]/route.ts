// One rental product: its units, and the hires it's on from today.
import { NextResponse } from "next/server";
import { checkStates } from "@/lib/rentalRepairs";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { productFields } from "@/lib/rentalFields";
import { ensureWebSlugs, pingRentalsSites } from "@/lib/rentalsWeb";

const load = (id: number) => prisma.rentalProduct.findUnique({ where: { id }, select: { id: true, entityId: true } });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load(parseInt((await params).id));
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const product = await prisma.rentalProduct.findUnique({
    where: { id: p.id },
    omit: { photoData: true },
    include: {
      units: { orderBy: { barcode: "asc" }, include: {
        container: { select: { id: true, barcode: true, product: { select: { name: true } } } }, contents: { select: { id: true, barcode: true, product: { select: { name: true } } } },
        hireUnits: { where: { backAt: null }, select: { hire: { select: { id: true, number: true, title: true } } } }, // out on a hire right now
      } },
      hireLines: { where: { hire: { returnDate: { gte: today }, status: { in: ["quote", "confirmed", "out"] } } }, include: { hire: { select: { id: true, number: true, title: true, status: true, outDate: true, returnDate: true } } } },
      checks: { orderBy: { sortOrder: "asc" } },
      accessories: { orderBy: { sortOrder: "asc" }, select: { accessoryId: true, quantity: true, accessory: { select: { id: true, name: true, category: true } } } },
      accessoryOf: { select: { quantity: true, product: { select: { id: true, name: true } } } },
    },
  });
  // Each unit's inspections, and any repair open on it (3 Dec 2026)
  const ids = product!.units.map(u => u.id);
  const [states, repairs] = await Promise.all([checkStates(ids), prisma.rentalRepair.findMany({ where: { unitId: { in: ids }, status: "open" }, select: { id: true, unitId: true, fault: true } })]);
  return NextResponse.json({ ...product, units: product!.units.map(u => ({ ...u, checks: states.get(u.id) ?? [], repair: repairs.find(r => r.unitId === u.id) ?? null })) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load(parseInt((await params).id));
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  const f = productFields(await req.json().catch(() => ({})), false);
  if ("error" in f) return bad(f.error);
  if (f.data.isCase === false && await prisma.rentalUnit.count({ where: { container: { productId: p.id } } }))
    return bad("Empty its cases first: units are still packed in them");
  const before = await prisma.rentalProduct.findUnique({ where: { id: p.id }, select: { onWebsite: true } });
  const saved = await prisma.rentalProduct.update({ where: { id: p.id }, data: f.data, omit: { photoData: true } });
  // Ticked for the website: give it a web address, and ask the website to refresh
  if (saved.onWebsite) await ensureWebSlugs(p.entityId, [p.id]);
  if (saved.onWebsite || before?.onWebsite) pingRentalsSites();
  return NextResponse.json(saved);
}

/** Deleting is only for mistakes: a product that's been on a hire is archived instead. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await load(parseInt((await params).id));
  if (!p) return notFound();
  const a = await staffForEntity(p.entityId);
  if ("error" in a) return a.error;
  if (await prisma.rentalHireLine.count({ where: { productId: p.id } }) || await prisma.rentalHireUnit.count({ where: { unit: { productId: p.id } } })) {
    await prisma.rentalProduct.update({ where: { id: p.id }, data: { archived: true } });
    pingRentalsSites();
    return NextResponse.json({ archived: true });
  }
  await prisma.rentalProduct.delete({ where: { id: p.id } });
  return NextResponse.json({ deleted: true });
}
