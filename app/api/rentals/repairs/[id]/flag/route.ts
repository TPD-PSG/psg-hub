// A supplier's repair bill, flagged to Finance to pay (3 Dec 2026); DELETE ?flag= withdraws it while open.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { raiseFlag } from "@/lib/financeFlags";

async function access(raw: string) {
  const r = await prisma.rentalRepair.findUnique({ where: { id: parseInt(raw) }, include: { unit: { select: { barcode: true, product: { select: { name: true } } } }, hire: { select: { number: true } } } });
  if (!r) return { error: notFound() };
  const a = await staffForEntity(r.entityId);
  return "error" in a ? { error: a.error } : { r, userId: a.user.userId };
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const x = await access((await params).id);
  if ("error" in x) return x.error;
  const { r } = x;
  if (r.where !== "supplier" || !r.supplierName) return bad("Only a repair sent to a supplier is paid by Finance");
  if (!r.cost || r.cost <= 0) return bad("Add what the repair costs first");
  const res = await raiseFlag({
    key: `repair:${r.id}`, entityId: r.entityId, kind: "repair", hireId: r.hireId, repairId: r.id, party: r.supplierName,
    description: `Repair: ${r.unit.product.name} ${r.unit.barcode}${r.hire ? ` (back damaged from ${r.hire.number})` : ""}`, netAmount: Math.round(r.cost * 100) / 100, vatAmount: 0, dueDate: null,
    details: [r.fault, r.workDone ? `Work done: ${r.workDone}` : null, r.sentAt ? `Sent ${r.sentAt.toISOString().slice(0, 10)}${r.backAt ? `, back ${r.backAt.toISOString().slice(0, 10)}` : ""}` : null].filter(Boolean).join("\n"),
  }, x.userId);
  if ("error" in res) return bad(res.error, res.status);
  return NextResponse.json(await prisma.financeFlag.findUnique({ where: { id: res.flag.id } }), { status: res.created ? 201 : 200 });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const x = await access((await params).id);
  if ("error" in x) return x.error;
  const flagId = Number(new URL(req.url).searchParams.get("flag"));
  const f = Number.isInteger(flagId) ? await prisma.financeFlag.findUnique({ where: { id: flagId } }) : null;
  if (!f || f.repairId !== x.r.id) return notFound();
  const gone = await prisma.financeFlag.deleteMany({ where: { id: f.id, status: "open" } });
  if (!gone.count) return bad("Finance has already dealt with this, so it can't be withdrawn", 409);
  return NextResponse.json({ deleted: true });
}
