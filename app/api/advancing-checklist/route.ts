// The advancing checklist (14 Dec 2026): ?tourStopId= for a tour stop, ?productionId= for a show's one
// venue. Whoever can see the production's Advancing section reads and ticks it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { ChecklistError, applyChange, parseChecklist } from "@/lib/advancingChecklistCore";

type Target = { kind: "stop" | "show"; id: number; raw: string | null };

async function target(q: { tourStopId?: unknown; productionId?: unknown }): Promise<{ error: NextResponse } | { t: Target; userId: number }> {
  const stopId = Number(q.tourStopId) || 0, prodId = Number(q.productionId) || 0;
  let t: Target, pid: number;
  if (stopId) {
    const s = await prisma.tourStop.findUnique({ where: { id: stopId }, select: { productionId: true, advancingChecklist: true } });
    if (!s) return { error: NextResponse.json({ error: "Tour stop not found" }, { status: 404 }) };
    t = { kind: "stop", id: stopId, raw: s.advancingChecklist }; pid = s.productionId;
  } else if (prodId) {
    const p = await prisma.production.findUnique({ where: { id: prodId }, select: { advancingChecklist: true } });
    if (!p) return { error: NextResponse.json({ error: "Production not found" }, { status: 404 }) };
    t = { kind: "show", id: prodId, raw: p.advancingChecklist }; pid = prodId;
  } else return { error: NextResponse.json({ error: "Pick a tour stop or production" }, { status: 400 }) };
  const access = await requireProductionAccess(pid, "advancing");
  if ("error" in access) return { error: access.error };
  return { t, userId: access.userId };
}

export async function GET(req: Request) {
  const q = Object.fromEntries(new URL(req.url).searchParams);
  const r = await target(q);
  if ("error" in r) return r.error;
  return NextResponse.json(parseChecklist(r.t.raw));
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const r = await target(body);
  if ("error" in r) return r.error;
  const me = await prisma.user.findUnique({ where: { id: r.userId }, select: { name: true } });
  let next;
  try { next = applyChange(parseChecklist(r.t.raw), body, me?.name ?? null); } catch (e) {
    if (e instanceof ChecklistError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  const json = JSON.stringify(next);
  if (r.t.kind === "stop") await prisma.tourStop.update({ where: { id: r.t.id }, data: { advancingChecklist: json } });
  else await prisma.production.update({ where: { id: r.t.id }, data: { advancingChecklist: json } });
  return NextResponse.json(next);
}
