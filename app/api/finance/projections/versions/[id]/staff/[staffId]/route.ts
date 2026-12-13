// Finance › Projections stage 4 (13 Dec 2026): change or remove one person in a version's staff plan.
// Needs edit access and the See salaries tick.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { lockCheck } from "@/lib/projectionsLock";
import { checkStaff } from "@/lib/projectionsLines";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; staffId: string }> };

async function guard(ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return { error: who.error };
  if (!who.seeSalaries) return { error: NextResponse.json({ error: "Changing the staff plan needs the See salaries tick (Admin › Users)" }, { status: 403 }) };
  const { id, staffId } = await ctx.params;
  const vid = Number(id), sid = Number(staffId);
  const row = Number.isInteger(vid) && vid > 0 && Number.isInteger(sid) && sid > 0 ? await prisma.projectionStaff.findFirst({ where: { id: sid, versionId: vid }, select: { id: true } }) : null;
  if (!row) return { error: NextResponse.json({ error: "That person isn't in this version any more" }, { status: 404 }) };
  const locked = await lockCheck(vid);
  if (locked) return { error: locked };
  return { row };
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const g = await guard(ctx);
  if ("error" in g) return g.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const c = await checkStaff(b, false);
  if ("error" in c) return NextResponse.json(c, { status: 400 });
  if (c.data.entityId === null) c.data.company = null;
  await prisma.projectionStaff.update({ where: { id: g.row.id }, data: c.data });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const g = await guard(ctx);
  if ("error" in g) return g.error;
  await prisma.projectionStaff.delete({ where: { id: g.row.id } });
  return NextResponse.json({ ok: true });
}
