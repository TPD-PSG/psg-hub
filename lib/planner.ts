// The resource planner (resource planning, Dec 2026): who's on what, day by day, for a few weeks.
// Shared by the server, the page and the tests (no server imports). Each person's row is laid out as
// bars in lanes (two things the same days sit one above the other), and their clash days are marked:
// two different jobs on one day, or a job on a day they're on holiday (approved or still waiting).

export type PlanKind = "show" | "hire" | "crew" | "leave";
export type PlanItem = {
  id: string; kind: PlanKind; label: string; sub?: string | null; href?: string | null;
  from: string; to: string; days?: string[] | null; // days: only these dates (a run of days), else every day from–to
  group: string; // what it is, for clashes: two items of one group (e.g. one production) never clash
  pending?: boolean; // leave still waiting for approval
  color?: string | null;
};
export type Bar = { item: PlanItem; start: number; end: number; lane: number };

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The Monday on or before a day. */
export function mondayOf(day: string) {
  const t = ms(day), wd = new Date(t).getUTCDay();
  return iso(t - ((wd + 6) % 7) * DAY);
}

/** The days shown: `weeks` whole weeks from the Monday of `from`. */
export function planDays(from: string, weeks: number) {
  const start = ms(mondayOf(from));
  return Array.from({ length: weeks * 7 }, (_, i) => iso(start + i * DAY));
}

/** The shown days an item covers. */
export function itemDays(item: PlanItem, days: string[]) {
  if (item.days?.length) { const set = new Set(item.days.map(d => d.slice(0, 10))); return days.filter(d => set.has(d)); }
  return days.filter(d => d >= item.from.slice(0, 10) && d <= item.to.slice(0, 10));
}

/**
 * A row's bars (each run of days in a row is one bar; a run of days with gaps is several) in lanes,
 * and its clash days (as indexes into `days`).
 */
export function layoutRow(items: PlanItem[], days: string[]) {
  const pos = new Map(days.map((d, i) => [d, i]));
  const segs: Omit<Bar, "lane">[] = [];
  for (const item of items) {
    const idx = itemDays(item, days).map(d => pos.get(d)!).sort((a, b) => a - b);
    let s = -1, prev = -2;
    for (const i of idx) {
      if (i !== prev + 1) { if (s >= 0) segs.push({ item, start: s, end: prev }); s = i; }
      prev = i;
    }
    if (s >= 0) segs.push({ item, start: s, end: prev });
  }
  // Leave first (its own lane at the top when it can), then by start, longer first
  segs.sort((a, b) => (a.item.kind === "leave" ? 0 : 1) - (b.item.kind === "leave" ? 0 : 1) || a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const laneEnds: number[] = [];
  const bars: Bar[] = segs.map(sg => {
    let lane = laneEnds.findIndex(e => e < sg.start);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(sg.end); } else laneEnds[lane] = sg.end;
    return { ...sg, lane };
  });
  const clash: number[] = [];
  for (let i = 0; i < days.length; i++) {
    const on = bars.filter(b => b.start <= i && b.end >= i);
    const work = new Set(on.filter(b => b.item.kind !== "leave").map(b => b.item.group));
    const off = on.some(b => b.item.kind === "leave");
    if (work.size >= 2 || (work.size >= 1 && off)) clash.push(i);
  }
  return { bars, lanes: Math.max(1, laneEnds.length), clash };
}

/** A clash as words: "Ann is on Curious Incident and H-2099-001 on Tue 3 Feb". */
export function clashWords(items: PlanItem[], day: string) {
  const on = items.filter(it => itemDays(it, [day]).length);
  return on.map(it => (it.kind === "leave" ? `${it.label}${it.pending ? " (waiting)" : ""}` : it.label)).join(" + ");
}

/** Every day from one date to another (inclusive). */
export function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let t = ms(from); t <= ms(to) && out.length < 800; t += DAY) out.push(iso(t));
  return out;
}

export type Clash = { label: string; kind: PlanKind; pending?: boolean; from: string; to: string; days: number };
/**
 * What a new or changed booking would clash with (clash warnings, resource planning): the person's
 * other items on any of its days, apart from the same job (same group). Leave always clashes with work.
 */
export function clashesWith(candidate: PlanItem, others: PlanItem[]): Clash[] {
  const mine = candidate.days?.length ? candidate.days.map(d => d.slice(0, 10)) : daysBetween(candidate.from, candidate.to);
  const out: Clash[] = [];
  for (const it of others) {
    if (it.id === candidate.id) continue;
    if (candidate.kind !== "leave" && it.kind !== "leave" && it.group === candidate.group) continue;
    if (candidate.kind === "leave" && it.kind === "leave") continue;
    const hit = itemDays(it, mine);
    if (hit.length) out.push({ label: it.kind === "leave" ? it.label : `${it.label}${it.sub ? ` (${it.sub})` : ""}`, kind: it.kind, pending: it.pending, from: hit[0], to: hit[hit.length - 1], days: hit.length });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/** A clash warning as one sentence: "Ann is already on Hamlet (LX) 3–5 Feb and on holiday 6 Feb." */
export function clashSentence(name: string, clashes: Clash[]) {
  const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const when = (c: Clash) => (c.from === c.to ? short(c.from) : `${short(c.from)} to ${short(c.to)}`);
  const parts = clashes.map(c => c.kind === "leave" ? `off (${c.label.toLowerCase()}${c.pending ? ", waiting for approval" : ""}) ${when(c)}` : `on ${c.label} ${when(c)}`);
  return `${name} is already ${parts.join(", and ")}.`;
}
