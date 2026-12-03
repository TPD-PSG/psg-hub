// Repairs in a rentals space (3 Dec 2026): GET lists the open ones and the last 50 closed; POST
// reports a fault on a unit by its barcode, which takes it out of service.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad, text } from "@/lib/rentalAccess";
import { cleanBarcode } from "@/lib/rentals";
import { openRepair, REPAIR_INCLUDE } from "@/lib/rentalRepairs";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const [open, closed] = await Promise.all([
    prisma.rentalRepair.findMany({ where: { entityId: s.space.id, status: "open" }, orderBy: { createdAt: "asc" }, include: REPAIR_INCLUDE }),
    prisma.rentalRepair.findMany({ where: { entityId: s.space.id, status: { not: "open" } }, orderBy: { closedAt: "desc" }, take: 50, include: REPAIR_INCLUDE }),
  ]);
  return NextResponse.json({ open, closed });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const code = cleanBarcode(b.barcode);
  if (!code) return bad("Scan or type the unit's barcode");
  const fault = text(b.fault, 1000);
  if (!fault) return bad("Say what's wrong with it");
  const unit = await prisma.rentalUnit.findFirst({ where: { barcode: code, product: { entityId: s.space.id } }, select: { id: true, status: true } });
  if (!unit) return bad(`Nothing here has the barcode ${code}`, 404);
  if (unit.status === "retired") return bad("That unit has been retired");
  const r = await openRepair({ entityId: s.space.id, unitId: unit.id, source: "manual", fault, userId: s.user.userId });
  return NextResponse.json(await prisma.rentalRepair.findUnique({ where: { id: r.id }, include: REPAIR_INCLUDE }), { status: 201 });
}
