// Finance › Projections (13 Dec 2026): rolling the real figures in (the sum: lib/projectionsRollInCore.ts).
// rollPlan() works it out; rolled() is the version as it would be, in memory (for the preview and the
// quarterly review's re-forecast); saveRollIn() saves it as the year's next version, so the one it came from
// stays as it was.
import { prisma } from "@/lib/prisma";
import { bookOfEntity } from "@/lib/nominalCodes";
import { londonToday } from "@/lib/today";
import { movesFor } from "@/lib/projectionsActuals";
import { pastWeeks } from "@/lib/projectionsActualsCore";
import { copyVersion } from "@/lib/projectionsCopy";
import { rollIn, SUSPENSE } from "@/lib/projectionsRollInCore";
import { gridOf, type LoadedVersion } from "@/lib/projectionsVersion";

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export async function rollPlan(v: LoadedVersion, today = londonToday()) {
  const grid = gridOf(v);
  const n = pastWeeks(grid.dates, today);
  const { moves } = await movesFor(v, grid.dates, today);
  const byId = new Map(grid.lines.map(l => [l.id, l]));
  const r = rollIn(grid.dates, n, v.lines.map(l => ({ id: l.id, section: l.section, code: l.nominalCode, rule: l.rule, amounts: byId.get(l.id)?.amounts ?? [], sortOrder: l.sortOrder })), moves);
  const codes = [...new Set(r.added.map(a => a.code))];
  const names = new Map((codes.length ? await prisma.nominalCode.findMany({ where: { book: await bookOfEntity(v.projection.entityId), code: { in: codes } }, select: { code: true, name: true } }) : []).map(x => [x.code, x.name]));
  const added = r.added.map(a => ({ ...a, name: a.code === SUSPENSE ? `Real money not coded yet (${a.dir === "in" ? "in" : "out"})` : `${names.get(a.code) ?? `Sage ${a.code}`} (real)` }));
  return { ...r, added };
}
export type RollPlan = Awaited<ReturnType<typeof rollPlan>>;

/** The version with the real figures rolled in, in memory (added lines have ids from −100 down). */
export function rolled(v: LoadedVersion, plan: RollPlan): LoadedVersion {
  const typed = (amounts: number[]) => ({ rule: "typed", ruleData: null, amounts: JSON.stringify(amounts) });
  let order = Math.max(0, ...v.lines.map(l => l.sortOrder)) + 1;
  const extra = plan.added.map((a, i) => ({
    ...v.lines[0], id: -100 - i, versionId: v.id, section: a.section, dir: a.dir, nominalCode: a.code, name: a.name, vat: a.vat, partEntityId: null, otherEntityId: null, part: null, hubSource: null, sortOrder: order++,
    ...typed(a.amounts),
  })) as LoadedVersion["lines"];
  return {
    ...v, actualWeeks: plan.weeks,
    lines: [...v.lines.map(l => (plan.changes.has(l.id) ? { ...l, ...typed(plan.changes.get(l.id)!) } : l)), ...extra],
  };
}

export async function saveRollIn(v: LoadedVersion, userId: number, plan: RollPlan, label?: string) {
  return copyVersion(v, userId, label || `${v.label} + real to ${plan.through ? day(plan.through) : "now"}`, {
    line: l => (plan.changes.has(l.id) ? { rule: "typed", ruleData: null, amounts: JSON.stringify(plan.changes.get(l.id)) } : null),
    add: plan.added.map(a => ({ section: a.section, dir: a.dir, nominalCode: a.code, name: a.name, vat: a.vat, amounts: a.amounts })),
    actualWeeks: plan.weeks, rolledFromId: v.id,
  });
}
