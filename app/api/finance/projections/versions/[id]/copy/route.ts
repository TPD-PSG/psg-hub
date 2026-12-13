// Finance › Projections stage 2 (13 Dec 2026): "Save as new version" — copies a version (lines, rules,
// staff plan, notes and settings, including the P&L ones) as the year's next version, so the old one stays as it was.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProjections } from "@/lib/projectionsAccess";
import { loadVersion, ruleOf } from "@/lib/projectionsVersion";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections(true);
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  const v = Number.isInteger(id) && id > 0 ? await loadVersion(id) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const b = await req.json().catch(() => ({})) as { label?: unknown };
  const top = await prisma.projectionVersion.aggregate({ where: { projectionId: v.projectionId }, _max: { number: true } });
  const number = (top._max.number ?? 0) + 1;
  const taken = new Set((await prisma.projectionVersion.findMany({ where: { projectionId: v.projectionId }, select: { label: true } })).map(x => x.label));
  let label = String(b.label ?? "").trim().slice(0, 40) || `V${number}`;
  for (let n = 2; taken.has(label); n++) label = `${String(b.label ?? "").trim().slice(0, 40) || `V${number}`} (${n})`;

  const copy = await prisma.$transaction(async tx => {
    const nv = await tx.projectionVersion.create({
      data: {
        projectionId: v.projectionId, number, label, source: v.source, firstWeek: v.firstWeek, weeks: v.weeks, weekNotes: v.weekNotes, createdById: who.userId,
        openingBalance: v.openingBalance, openingVat: v.openingVat, vatWorked: v.vatWorked, yearEndTyped: v.yearEndTyped, depYears: v.depYears, depOpening: v.depOpening, aia: v.aia,
        warnBelow: v.warnBelow,
        ideas: { create: v.ideas.map(({ name, nominalCode, partEntityId, price, vat, vatBack, way, week, depositPct, balanceWeek, deposit, monthly, months, firstPayWeek, depYears, on, appliedAt, sortOrder }) => ({ name, nominalCode, partEntityId, price, vat, vatBack, way, week, depositPct, balanceWeek, deposit, monthly, months, firstPayWeek, depYears, on, appliedAt, sortOrder })) },
        staff: { create: v.staff.map(({ role, name, company, entityId, office, salary, director, months, niOverride, pensionOverride, reviewedSalary, sortOrder }) => ({ role, name, company, entityId, office, salary, director, months, niOverride, pensionOverride, reviewedSalary, sortOrder })) },
      },
    });
    // lines one by one so a percentage line can point at its new copies
    const map = new Map<number, number>();
    for (const l of v.lines) {
      const n = await tx.projectionLine.create({ data: { versionId: nv.id, section: l.section, dir: l.dir, nominalCode: l.nominalCode, name: l.name, partEntityId: l.partEntityId, otherEntityId: l.otherEntityId, rule: l.rule, ruleData: l.ruleData, vat: l.vat, amounts: l.amounts, sortOrder: l.sortOrder, hubSource: l.hubSource } });
      map.set(l.id, n.id);
    }
    for (const l of v.lines) {
      const r = ruleOf(l);
      if (r.rule !== "percent") continue;
      await tx.projectionLine.update({ where: { id: map.get(l.id)! }, data: { ruleData: JSON.stringify({ ...r.data, of: r.data.of.map(o => map.get(o)).filter(Boolean) }) } });
    }
    return nv;
  });
  return NextResponse.json({ versionId: copy.id, label: copy.label });
}
