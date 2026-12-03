// Inspections in a rentals space (3 Dec 2026). GET: every unit in service whose product needs checks,
// with where each check stands (overdue, never done, failed, due soon). POST records a result by
// barcode: { barcode, kind (or checkId), passed, doneBy, doneAt?, notes? }. A fail opens a repair.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals, bad, text, parseDay } from "@/lib/rentalAccess";
import { cleanBarcode } from "@/lib/rentals";
import { checkStates, checkName, recordCheck, CHECK_KINDS } from "@/lib/rentalRepairs";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const units = await prisma.rentalUnit.findMany({
    where: { status: { in: ["available", "repair"] }, product: { entityId: s.space.id, archived: false, checks: { some: {} } } },
    select: { id: true, barcode: true, status: true, location: true, product: { select: { id: true, name: true, category: true } }, hireUnits: { where: { backAt: null }, select: { hire: { select: { number: true } } } } },
    orderBy: [{ product: { name: "asc" } }, { barcode: "asc" }],
  });
  const states = await checkStates(units.map(u => u.id));
  const rows = units.map(u => ({ unit: { id: u.id, barcode: u.barcode, status: u.status, location: u.location, product: u.product, outOn: u.hireUnits[0]?.hire.number ?? null }, checks: states.get(u.id) ?? [] }));
  const count = (st: string) => rows.reduce((n, r) => n + r.checks.filter(c => c.state === st).length, 0);
  const kinds = await prisma.rentalCheck.findMany({ where: { product: { entityId: s.space.id } }, select: { kind: true, label: true }, distinct: ["kind", "label"] });
  return NextResponse.json({
    rows: rows.filter(r => r.checks.some(c => c.state !== "ok")),
    counts: { units: rows.length, failed: count("failed"), overdue: count("overdue"), never: count("never"), soon: count("soon") },
    kinds: kinds.map(k => ({ kind: k.kind, label: k.label, name: checkName(k) })),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const b = await req.json().catch(() => ({}));
  const code = cleanBarcode(b.barcode);
  if (!code) return bad("Scan or type the unit's barcode");
  if (typeof b.passed !== "boolean") return bad("Did it pass or fail?");
  const doneBy = text(b.doneBy, 120);
  if (!doneBy) return bad("Who did it?");
  const doneAt = b.doneAt ? parseDay(b.doneAt) : (() => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d; })();
  if (!doneAt) return bad("When was it done?");
  if (doneAt.getTime() > Date.now() + 86400000) return bad("It can't be done in the future");
  const unit = await prisma.rentalUnit.findFirst({ where: { barcode: code, product: { entityId: s.space.id } }, select: { id: true, barcode: true, status: true, product: { select: { name: true, checks: true } } } });
  if (!unit) return bad(`Nothing here has the barcode ${code}`, 404);
  const checks = unit.product.checks;
  const check = b.checkId ? checks.find(c => c.id === Number(b.checkId))
    : checks.find(c => c.kind === b.kind && (b.label ? c.label === b.label : true));
  if (!check) {
    const what = typeof b.kind === "string" && b.kind in CHECK_KINDS ? CHECK_KINDS[b.kind as keyof typeof CHECK_KINDS] : "that check";
    return bad(`${unit.product.name} doesn't need ${what}. Add it to the product on Kit first.`, 409);
  }
  const rec = await recordCheck({ unit: { id: unit.id, barcode: unit.barcode, productName: unit.product.name, entityId: s.space.id }, check, doneAt, passed: b.passed, doneBy, notes: text(b.notes, 500), userId: s.user.userId });
  return NextResponse.json({ record: rec, message: `${unit.product.name} ${unit.barcode}: ${checkName(check)} ${b.passed ? "passed" : "FAILED, and put into repair"}` }, { status: 201 });
}
