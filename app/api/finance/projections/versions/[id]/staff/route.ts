// Finance › Projections stage 4 (13 Dec 2026): add a person to a version's staff plan. Needs edit access
// and the See salaries tick (admins always have it), as the plan holds pay.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { lockCheck } from "@/lib/projectionsLock";
import { checkStaff } from "@/lib/projectionsLines";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const locked = await lockCheck((await ctx.params).id);
  if (locked) return locked;
  if (!who.seeSalaries) return NextResponse.json({ error: "Changing the staff plan needs the See salaries tick (Admin › Users)" }, { status: 403 });
  const id = Number((await ctx.params).id);
  const v = Number.isInteger(id) && id > 0 ? await prisma.projectionVersion.findUnique({ where: { id }, select: { id: true } }) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const c = await checkStaff(b, true);
  if ("error" in c) return NextResponse.json(c, { status: 400 });
  const last = await prisma.projectionStaff.aggregate({ where: { versionId: v.id }, _max: { sortOrder: true } });
  const row = await prisma.projectionStaff.create({
    data: { versionId: v.id, role: c.data.role!, salary: c.data.salary!, months: c.data.months!, name: c.data.name ?? null, office: c.data.office ?? null, director: c.data.director ?? false,
      entityId: c.data.entityId ?? null, company: c.data.company ?? null, niOverride: c.data.niOverride ?? null, pensionOverride: c.data.pensionOverride ?? null, sortOrder: (last._max.sortOrder ?? 0) + 1 },
  });
  return NextResponse.json({ id: row.id });
}
