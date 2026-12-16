// Finance › Projections: copying a version as the year's next one ("Save as new version"; moved here on
// 13 Dec 2026 so rolling the real figures in can use it too). Lines, rules, staff plan, ideas, notes and
// settings are copied; percentage lines point at their new copies. A copy is never signed off.
import { prisma } from "@/lib/prisma";
import { ruleOf, type LoadedVersion } from "@/lib/projectionsVersion";

type L = LoadedVersion["lines"][number];
export type NewLine = { section: string; dir: string; nominalCode: string; name: string; vat: boolean; amounts: number[] };
export type CopyOpts = {
  /** changes to a line as it's copied (rule, ruleData, amounts as JSON) */
  line?: (l: L) => { rule?: string; ruleData?: string | null; amounts?: string } | null;
  /** extra lines added at the end of their section */
  add?: NewLine[];
  actualWeeks?: number;
  rolledFromId?: number | null;
};

/** The year's next free label: `want` (or V<number>), with (2), (3)… added if it's taken. */
async function freeLabel(projectionId: number, number: number, want: string) {
  const taken = new Set((await prisma.projectionVersion.findMany({ where: { projectionId }, select: { label: true } })).map(x => x.label));
  const base = want.trim().slice(0, 40) || `V${number}`;
  let label = base;
  for (let n = 2; taken.has(label); n++) label = `${base} (${n})`;
  return label;
}

export async function copyVersion(v: LoadedVersion, userId: number, want: string, opts: CopyOpts = {}) {
  const top = await prisma.projectionVersion.aggregate({ where: { projectionId: v.projectionId }, _max: { number: true } });
  const number = (top._max.number ?? 0) + 1;
  const label = await freeLabel(v.projectionId, number, want);
  return prisma.$transaction(async tx => {
    const nv = await tx.projectionVersion.create({
      data: {
        projectionId: v.projectionId, number, label, source: v.source, firstWeek: v.firstWeek, weeks: v.weeks, weekNotes: v.weekNotes, plNotes: v.plNotes, createdById: userId,
        openingBalance: v.openingBalance, openingVat: v.openingVat, vatWorked: v.vatWorked, yearEndTyped: v.yearEndTyped, depYears: v.depYears, depOpening: v.depOpening, aia: v.aia, debtorDays: v.debtorDays, creditorDays: v.creditorDays,
        warnBelow: v.warnBelow, actualWeeks: opts.actualWeeks ?? v.actualWeeks, rolledFromId: opts.rolledFromId === undefined ? v.rolledFromId : opts.rolledFromId,
        ideas: { create: v.ideas.map(({ name, nominalCode, partEntityId, price, vat, vatBack, way, week, depositPct, balanceWeek, deposit, monthly, months, firstPayWeek, depYears, on, appliedAt, sortOrder }) => ({ name, nominalCode, partEntityId, price, vat, vatBack, way, week, depositPct, balanceWeek, deposit, monthly, months, firstPayWeek, depYears, on, appliedAt, sortOrder })) },
        staff: { create: v.staff.map(({ role, name, company, entityId, office, salary, director, months, niOverride, pensionOverride, reviewedSalary, sortOrder }) => ({ role, name, company, entityId, office, salary, director, months, niOverride, pensionOverride, reviewedSalary, sortOrder })) },
      },
    });
    // lines one by one so a percentage line can point at its new copies
    const map = new Map<number, number>();
    for (const l of v.lines) {
      const ch = opts.line?.(l) ?? {};
      const n = await tx.projectionLine.create({ data: { versionId: nv.id, section: l.section, dir: l.dir, nominalCode: l.nominalCode, name: l.name, note: l.note, cellNotes: l.cellNotes, partEntityId: l.partEntityId, otherEntityId: l.otherEntityId, loanRate: l.loanRate, loanOwed: l.loanOwed, rule: ch.rule ?? l.rule, ruleData: ch.ruleData !== undefined ? ch.ruleData : l.ruleData, vat: l.vat, amounts: ch.amounts ?? l.amounts, sortOrder: l.sortOrder, hubSource: l.hubSource } });
      map.set(l.id, n.id);
    }
    for (const l of v.lines) {
      const ch = opts.line?.(l);
      if (ch?.rule && ch.rule !== "percent") continue;
      const r = ruleOf(l);
      if (r.rule !== "percent") continue;
      await tx.projectionLine.update({ where: { id: map.get(l.id)! }, data: { ruleData: JSON.stringify({ ...r.data, of: r.data.of.map(o => map.get(o)).filter(Boolean) }) } });
    }
    let order = Math.max(0, ...v.lines.map(l => l.sortOrder)) + 1;
    for (const a of opts.add ?? []) await tx.projectionLine.create({ data: { versionId: nv.id, section: a.section, dir: a.dir, nominalCode: a.nominalCode, name: a.name, vat: a.vat, rule: "typed", amounts: JSON.stringify(a.amounts), sortOrder: order++ } });
    return nv;
  });
}
