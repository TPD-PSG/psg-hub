// Change or remove one of a hire's travel and stay costs. Removing it withdraws an open Finance flag
// (one Finance has paid stays on record) and takes its client charge line off the hire.
import { settledReason } from "@/lib/financeFlags";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { costFields, type CostIn } from "@/lib/hireCosts";
import { checkRefs, costsState, costOut, saveCost } from "@/lib/hireCostsServer";

const load = (id: number) => (Number.isInteger(id) ? prisma.rentalHireCost.findUnique({ where: { id }, include: { hire: { select: { entityId: true } } } }) : null);
const out = async (hireId: number) => { const s = await costsState(hireId); return { ...s, costs: s.costs.map(costOut) }; };

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await load(parseInt((await params).id));
  if (!c) return notFound();
  const a = await staffForEntity(c.hire.entityId);
  if ("error" in a) return a.error;
  const settled = await settledReason({ hireId: c.hireId, costId: c.id });
  if (settled) return bad(settled);
  const was = costOut(c);
  const f = costFields(await req.json().catch(() => ({})), { ...was, kind: was.kind as CostIn["kind"], status: was.status as CostIn["status"] });
  if ("error" in f) return bad(f.error);
  const refs = await checkRefs(c.hireId, f.data);
  if (refs) return bad(refs);
  await saveCost(c.hireId, f.data, c.id);
  return NextResponse.json(await out(c.hireId));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await load(parseInt((await params).id));
  if (!c) return notFound();
  const a = await staffForEntity(c.hire.entityId);
  if ("error" in a) return a.error;
  await prisma.financeFlag.deleteMany({ where: { costId: c.id, status: "open" } });
  await prisma.rentalHireCost.delete({ where: { id: c.id } }); // its charge line goes with it
  return NextResponse.json(await out(c.hireId));
}
