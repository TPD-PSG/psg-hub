// Phone app stage 7l (11 Dec 2026): look up one rental unit by its barcode, for the staff of its rentals
// space: what it is, where it is, its inspections (PAT, LOLER…) and where each stands, its open repairs
// and its last few results. Recording a check, reporting a fault and the repair steps use the Hub's own
// rentals routes; this only reads.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad } from "@/lib/rentalAccess";
import { cleanBarcode } from "@/lib/rentals";
import { checkStates, REPAIR_INCLUDE } from "@/lib/rentalRepairs";

export const dynamic = "force-dynamic";

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const s = await staffInRentals(url.searchParams.get("space") ?? "");
  if ("error" in s) return s.error;
  const code = cleanBarcode(url.searchParams.get("code"));
  if (!code) return bad("Scan or type the unit's barcode");
  const unit = await prisma.rentalUnit.findFirst({
    where: { barcode: code, product: { entityId: s.space.id } },
    select: {
      id: true, barcode: true, serial: true, status: true, location: true, notes: true,
      product: { select: { id: true, name: true, category: true } },
      hireUnits: { where: { backAt: null }, select: { hire: { select: { id: true, number: true, title: true } } } },
      checkRecords: { orderBy: [{ doneAt: "desc" }, { id: "desc" }], take: 5, select: { id: true, doneAt: true, passed: true, doneBy: true, notes: true, check: { select: { kind: true, label: true } } } },
    },
  });
  if (!unit) return bad(`Nothing here has the barcode ${code}`, 404);
  const [states, repairs] = await Promise.all([
    checkStates([unit.id]),
    prisma.rentalRepair.findMany({ where: { unitId: unit.id, status: "open" }, orderBy: { createdAt: "asc" }, include: REPAIR_INCLUDE }),
  ]);
  return NextResponse.json({
    unit: { id: unit.id, barcode: unit.barcode, serial: unit.serial, status: unit.status, location: unit.location, notes: unit.notes, product: unit.product, outOn: unit.hireUnits[0]?.hire ?? null },
    checks: (states.get(unit.id) ?? []).map(c => ({ checkId: c.checkId, name: c.name, kind: c.kind, intervalMonths: c.intervalMonths, state: c.state, lastDone: iso(c.lastDone), passed: c.passed, nextDue: iso(c.nextDue), doneBy: c.doneBy })),
    history: unit.checkRecords.map(r => ({ id: r.id, doneAt: iso(r.doneAt), passed: r.passed, doneBy: r.doneBy, notes: r.notes, kind: r.check.kind, label: r.check.label })),
    repairs,
  });
}
