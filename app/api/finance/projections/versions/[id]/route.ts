// Finance › Projections (12 Dec 2026): one saved version — its weeks, lines (with Sage code and part)
// and staff plan. Pay is left out unless the person is an admin or has the See salaries tick.
// Stage 2 (13 Dec 2026): GET also sends the worked-out weekly cash (rules, quarterly VAT, running balance);
// PATCH changes the version's settings (name, opening cash, VAT owed at the start, worked-out VAT, VAT quarters).
// DELETE removes the version (and the year's projection when it was the last one).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { nominalList } from "@/lib/nominalCodes";
import { projectionCompanies } from "@/lib/projectionsData";
import { gridOf, loadVersion, parseArr, ruleOf } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const idOf = async (ctx: Ctx) => { const n = Number((await ctx.params).id); return Number.isInteger(n) && n > 0 ? n : null; };
const gone = () => NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });

export async function GET(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const v = id ? await loadVersion(id) : null;
  if (!v) return gone();
  const [nominals, companies, newest] = await Promise.all([
    nominalList(true), projectionCompanies(),
    prisma.projectionVersion.findFirst({ where: { projectionId: v.projectionId }, orderBy: { number: "desc" }, select: { id: true } }),
  ]);
  const names = new Map(nominals.map(n => [n.code, n.name]));
  const grid = gridOf(v);
  const byLine = new Map(grid.lines.map(l => [l.id, l]));
  return NextResponse.json({
    id: v.id, label: v.label, number: v.number, source: v.source, createdAt: v.createdAt.toISOString(), by: v.createdBy?.name ?? null, latest: newest?.id === v.id,
    company: v.projection.entity.name, entityId: v.projection.entityId, yearEnd: v.projection.yearEnd.toISOString().slice(0, 10),
    settings: { openingBalance: v.openingBalance, openingVat: v.openingVat, vatWorked: v.vatWorked, vatStagger: v.projection.vatStagger },
    parts: companies.find(c => c.id === v.projection.entityId)?.parts ?? [],
    weeks: grid.dates,
    notes: parseArr(v.weekNotes, []),
    lines: v.lines.map(l => {
      const g = byLine.get(l.id)!;
      const r = ruleOf(l);
      return {
        id: l.id, section: l.section, dir: l.dir, nominalCode: l.nominalCode, nominalName: names.get(l.nominalCode) ?? null, name: l.name,
        part: l.part ? { id: l.part.id, name: l.part.shortName || l.part.name } : null, vat: l.vat,
        rule: r.rule, ruleData: r.data, amounts: g.amounts, total: g.total, replaced: g.replaced,
      };
    }),
    grid: { sections: grid.sections, vat: grid.vat, moneyIn: grid.moneyIn, moneyOut: grid.moneyOut, net: grid.net, opening: grid.opening, closing: grid.closing, lowest: grid.lowest, yearEnd: grid.yearEnd },
    seeSalaries: who.seeSalaries, canEdit: who.canEdit,
    staff: v.staff.map(s => ({ id: s.id, role: s.role, name: s.name, company: s.company, office: s.office, director: s.director, months: parseArr<boolean>(s.months, []), salary: who.seeSalaries ? s.salary : null })),
  });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const v = id ? await prisma.projectionVersion.findUnique({ where: { id }, select: { id: true, projectionId: true } }) : null;
  if (!v) return gone();
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const data: { label?: string; openingBalance?: number; openingVat?: number; vatWorked?: boolean } = {};
  if (b.label !== undefined) {
    const label = String(b.label ?? "").trim().slice(0, 40);
    if (!label) return NextResponse.json({ error: "Give the version a name, like V9" }, { status: 400 });
    data.label = label;
  }
  for (const k of ["openingBalance", "openingVat"] as const) {
    if (b[k] === undefined) continue;
    const n = Number(b[k]);
    if (b[k] === null || b[k] === "" || !Number.isFinite(n) || Math.abs(n) > 1e10) return NextResponse.json({ error: k === "openingBalance" ? "Give the cash at the start as a number" : "Give the VAT owed at the start as a number" }, { status: 400 });
    data[k] = Math.round(n * 100) / 100;
  }
  if (b.vatWorked !== undefined) data.vatWorked = b.vatWorked === true;
  let stagger: number | undefined;
  if (b.vatStagger !== undefined) {
    stagger = Number(b.vatStagger);
    if (![1, 2, 3].includes(stagger)) return NextResponse.json({ error: "Choose when the VAT quarters end" }, { status: 400 });
  }
  await prisma.$transaction([
    prisma.projectionVersion.update({ where: { id: v.id }, data }),
    ...(stagger ? [prisma.projection.update({ where: { id: v.projectionId }, data: { vatStagger: stagger } })] : []),
  ]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = await idOf(ctx);
  const v = id ? await prisma.projectionVersion.findUnique({ where: { id }, select: { id: true, projectionId: true } }) : null;
  if (!v) return gone();
  await prisma.projectionVersion.delete({ where: { id: v.id } });
  if (!(await prisma.projectionVersion.count({ where: { projectionId: v.projectionId } }))) await prisma.projection.delete({ where: { id: v.projectionId } });
  return NextResponse.json({ ok: true });
}
