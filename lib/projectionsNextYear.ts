// Finance › Projections (15 Dec 2026): Start next year. Makes the company's next year from this year's main
// version, as V1: its lines and rules moved on a year, the staff plan on this year's pay (review back to 0%),
// the year's staff rates, VAT quarters and tax settings. Next year follows on from this one, so its cash, VAT
// owed, balance sheet, losses and loans at the start come from this year's main version, and keep up when it
// changes. Not copied: week notes (shows land on different weeks), purchase ideas and anything signed off.
import { prisma } from "@/lib/prisma";
import { FOLLOW, pickMain, MAIN_SELECT } from "@/lib/projectionsData";
import { loadVersion, ruleOf } from "@/lib/projectionsVersion";
import { paidSalary, ratesOf } from "@/lib/projectionsStaff";
import { moveAmounts, moveRepeat, nextWeeks, nextYearEnd } from "@/lib/projectionsNextYearCore";

const DAY = 86400e3;
const parse = (s: string): number[] => { try { const a = JSON.parse(s); return Array.isArray(a) ? a.map(Number) : []; } catch { return []; } };

export async function startNextYear(projectionId: number, userId: number) {
  const p = await prisma.projection.findUnique({ where: { id: projectionId }, select: { id: true, entityId: true, yearEnd: true, ...MAIN_SELECT } });
  if (!p) return { error: "That year isn't there any more", status: 404 } as const;
  const main = pickMain(p);
  if (!main) return { error: "This year has no versions to start from", status: 400 } as const;
  const v = await loadVersion(main.id);
  if (!v) return { error: "This year has no versions to start from", status: 400 } as const;
  const yeOld = p.yearEnd.toISOString().slice(0, 10);
  const yearEnd = nextYearEnd(yeOld);
  const ye = new Date(`${yearEnd}T00:00:00Z`);
  const clash = await prisma.projection.findFirst({ where: { entityId: p.entityId, yearEnd: { gt: p.yearEnd, lte: new Date(ye.getTime() + 60 * DAY) } }, select: { id: true } });
  if (clash) return { error: "Next year has already been started for this company", status: 409 } as const;

  const w = nextWeeks(v.firstWeek.toISOString().slice(0, 10), v.weeks, yeOld, yearEnd);
  const rates = ratesOf(v.projection.staffRates);
  return prisma.$transaction(async tx => {
    const np = await tx.projection.create({
      data: {
        entityId: p.entityId, yearEnd: ye, startSource: FOLLOW, vatStagger: v.projection.vatStagger, associated: v.projection.associated,
        staffRates: JSON.stringify({ ...rates, reviewPct: 0 }), eaClaim: v.projection.eaClaim, ctAuto: v.projection.ctAuto, alertDrift: v.projection.alertDrift,
      },
    });
    const nv = await tx.projectionVersion.create({
      data: {
        projectionId: np.id, number: 1, label: "V1", source: `Started from the year to ${yeOld}, ${v.label}`.slice(0, 200),
        firstWeek: new Date(`${w.firstWeek}T00:00:00Z`), weeks: w.weeks, weekNotes: "[]", createdById: userId,
        vatWorked: v.vatWorked, depYears: v.depYears, depOpening: v.depOpening, aia: v.aia, debtorDays: v.debtorDays, creditorDays: v.creditorDays, warnBelow: v.warnBelow,
        staff: {
          create: v.staff.map(s => ({
            role: s.role, name: s.name, company: s.company, entityId: s.entityId, office: s.office, director: s.director, months: s.months,
            niOverride: s.niOverride, pensionOverride: s.pensionOverride, sortOrder: s.sortOrder,
            salary: paidSalary({ salary: s.salary, reviewed: s.reviewedSalary }, rates), reviewedSalary: null,
          })),
        },
      },
    });
    const map = new Map<number, number>();
    for (const l of v.lines) {
      const r = ruleOf(l);
      let rule: string = r.rule, ruleData = l.ruleData;
      let amounts = moveAmounts(parse(l.amounts), w.shift, w.weeks);
      if (r.rule === "repeat") {
        // a repeat that had already stopped becomes a typed line with nothing in it
        const m = moveRepeat(r.data, w.shift, w.weeks);
        if (m) ruleData = JSON.stringify(m); else { rule = "typed"; ruleData = null; amounts = amounts.map(() => 0); }
      }
      const n = await tx.projectionLine.create({
        data: {
          versionId: nv.id, section: l.section, dir: l.dir, nominalCode: l.nominalCode, name: l.name, partEntityId: l.partEntityId, otherEntityId: l.otherEntityId,
          // loans carry on from this year's end figures (rate and amount owed), so they aren't copied
          loanRate: null, loanOwed: null, note: l.note, rule, ruleData, vat: l.vat, amounts: JSON.stringify(amounts), sortOrder: l.sortOrder, hubSource: l.hubSource,
        },
      });
      map.set(l.id, n.id);
    }
    for (const l of v.lines) {
      const r = ruleOf(l);
      if (r.rule !== "percent") continue;
      await tx.projectionLine.update({ where: { id: map.get(l.id)! }, data: { ruleData: JSON.stringify({ ...r.data, of: r.data.of.map(o => map.get(o)).filter(Boolean) }) } });
    }
    return { projectionId: np.id, versionId: nv.id, yearEnd, firstWeek: w.firstWeek, weeks: w.weeks, lines: v.lines.length, staff: v.staff.length };
  });
}
