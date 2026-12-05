// A hire's travel and stay (5 Dec 2026): hotels, travel, mileage, per diems and other expenses, and the
// rooms the crew booked on it may still need. PSG staff on the hire's space only.
import { settledReason } from "@/lib/financeFlags";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { costFields } from "@/lib/hireCosts";
import { checkRefs, costsState, costOut, saveCost } from "@/lib/hireCostsServer";

export const dynamic = "force-dynamic";

async function access(raw: string) {
  const id = parseInt(raw);
  const h = Number.isInteger(id) ? await prisma.rentalHire.findUnique({ where: { id }, select: { id: true, entityId: true } }) : null;
  if (!h) return { error: notFound() };
  const a = await staffForEntity(h.entityId);
  return "error" in a ? { error: a.error } : { hire: h };
}

const out = async (hireId: number) => { const s = await costsState(hireId); return { ...s, costs: s.costs.map(costOut) }; };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await access((await params).id);
  if ("error" in a) return a.error;
  return NextResponse.json(await out(a.hire.id));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await access((await params).id);
  if ("error" in a) return a.error;
  if ((await prisma.rentalHireCost.count({ where: { hireId: a.hire.id } })) >= 200) return bad("A hire can have up to 200 travel and stay costs");
  const settled = await settledReason({ hireId: a.hire.id });
  if (settled) return bad(settled);
  const f = costFields(await req.json().catch(() => ({})));
  if ("error" in f) return bad(f.error);
  const refs = await checkRefs(a.hire.id, f.data);
  if (refs) return bad(refs);
  await saveCost(a.hire.id, f.data);
  return NextResponse.json(await out(a.hire.id), { status: 201 });
}
