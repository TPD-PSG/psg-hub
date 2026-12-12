// Finance › Projections (12 Dec 2026): one saved version — its weeks, lines (with Sage code and part)
// and staff plan. Pay is left out unless the person is an admin or has the See salaries tick.
// DELETE removes the version (and the year's projection when it was the last one).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { nominalList } from "@/lib/nominalCodes";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (ctx: Ctx) => { const n = Number((await ctx.params).id); return Number.isInteger(n) && n > 0 ? n : null; };
const parseArr = <T,>(s: string, fallback: T[]): T[] => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : fallback; } catch { return fallback; } };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const v = id ? await prisma.projectionVersion.findUnique({
    where: { id },
    include: {
      projection: { select: { id: true, entityId: true, yearEnd: true, entity: { select: { name: true } } } },
      createdBy: { select: { name: true } },
      lines: { orderBy: { sortOrder: "asc" }, include: { part: { select: { id: true, name: true, shortName: true } } } },
      staff: { orderBy: { sortOrder: "asc" } },
    },
  }) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const names = new Map((await nominalList(true)).map(n => [n.code, n.name]));
  const DAY = 86400e3;
  return NextResponse.json({
    id: v.id, label: v.label, number: v.number, source: v.source, createdAt: v.createdAt.toISOString(), by: v.createdBy?.name ?? null,
    company: v.projection.entity.name, entityId: v.projection.entityId, yearEnd: v.projection.yearEnd.toISOString().slice(0, 10),
    weeks: Array.from({ length: v.weeks }, (_, i) => new Date(v.firstWeek.getTime() + i * 7 * DAY).toISOString().slice(0, 10)),
    notes: parseArr(v.weekNotes, []),
    lines: v.lines.map(l => {
      const amounts = parseArr<number>(l.amounts, []);
      return { id: l.id, section: l.section, dir: l.dir, nominalCode: l.nominalCode, nominalName: names.get(l.nominalCode) ?? null, name: l.name, part: l.part ? { id: l.part.id, name: l.part.shortName || l.part.name } : null, vat: l.vat, rule: l.rule, amounts, total: Math.round(amounts.reduce((a, b) => a + (Number(b) || 0), 0) * 100) / 100 };
    }),
    seeSalaries: who.seeSalaries, canEdit: who.canEdit,
    staff: v.staff.map(s => ({ id: s.id, role: s.role, name: s.name, company: s.company, office: s.office, director: s.director, months: parseArr<boolean>(s.months, []), salary: who.seeSalaries ? s.salary : null })),
  });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const v = id ? await prisma.projectionVersion.findUnique({ where: { id }, select: { id: true, projectionId: true } }) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  await prisma.projectionVersion.delete({ where: { id: v.id } });
  if (!(await prisma.projectionVersion.count({ where: { projectionId: v.projectionId } }))) await prisma.projection.delete({ where: { id: v.projectionId } });
  return NextResponse.json({ ok: true });
}
