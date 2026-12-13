// Finance › Projections (13 Dec 2026): the "what if" sliders worked out on a version, in memory (the sum:
// lib/projectionsWhatIfCore.ts). Lines on a percentage rule are worked out again from the changed lines, so
// costs that follow income move with it.
import { londonToday } from "@/lib/today";
import { pastWeeks } from "@/lib/projectionsActualsCore";
import { sideOf } from "@/lib/projectionsExtras";
import { changeLine, type Knobs } from "@/lib/projectionsWhatIfCore";
import { gridOf, type LoadedVersion } from "@/lib/projectionsVersion";

export async function whatIf(v: LoadedVersion, k: Knobs, today = londonToday()) {
  const grid = gridOf(v);
  const from = Math.max(pastWeeks(grid.dates, today), v.actualWeeks ?? 0);
  const byId = new Map(grid.lines.map(l => [l.id, l]));
  let past = { in: 0, out: 0 };
  const typed = (amounts: number[]) => ({ rule: "typed", ruleData: null, amounts: JSON.stringify(amounts) });
  // pass 1: every line but the percentage ones, changed and typed
  const one: LoadedVersion = { ...v, lines: v.lines.map(l => {
    if (l.rule === "percent") return l;
    const c = changeLine({ id: l.id, section: l.section, rule: l.rule, amounts: byId.get(l.id)?.amounts ?? [] }, from, k);
    if (c.past) past = l.section === "income" || l.section === "other_in" ? { ...past, in: past.in + c.past } : { ...past, out: past.out + c.past };
    return { ...l, ...typed(c.amounts) };
  }) };
  // pass 2: the percentage lines follow the changed lines, then take their own section's change
  const g1 = gridOf(one);
  const by1 = new Map(g1.lines.map(l => [l.id, l]));
  const two: LoadedVersion = { ...one, lines: one.lines.map(l => {
    if (l.rule !== "percent") return l;
    const followed = (by1.get(l.id)?.amounts ?? []).map((x, i) => (i < from ? byId.get(l.id)?.amounts[i] ?? 0 : x));
    const c = changeLine({ id: l.id, section: l.section, rule: "percent", amounts: followed }, from, { ...k, inLate: 0, outLate: 0 }, { shift: false });
    return { ...l, ...typed(c.amounts) };
  }) };
  const [before, after] = await Promise.all([sideOf(v), sideOf(two)]);
  const g2 = gridOf(two);
  return {
    from, fromDate: grid.dates[from] ?? null, dates: grid.dates,
    before: { ...before.summary, closing: grid.closing }, after: { ...after.summary, closing: g2.closing },
    past: { in: Math.round(past.in), out: Math.round(past.out) },
  };
}
