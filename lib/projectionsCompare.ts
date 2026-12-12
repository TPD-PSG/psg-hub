// Finance › Projections stage 7 (13 Dec 2026): comparing two versions of the same company's year, with no
// database. Lines are matched by section, Sage code and part (names often change between versions); the
// worked-out VAT is a row of its own. Weeks are lined up by date (a version starting later has gaps).
import { SECTIONS, type Section } from "./projectionsCore.ts";

const p2 = (n: number) => Math.round(n * 100) / 100;

export type Side = {
  dates: string[]; closing: number[];
  lines: { section: Section; dir: "in" | "out"; nominalCode: string; partEntityId: number | null; name: string; total: number; replaced: boolean }[];
  vatTotal: number | null; // worked-out VAT, when the version works it out
};
export type CompareRow = { key: string; section: Section; nominalCode: string; partEntityId: number | null; names: string[]; a: number; b: number; diff: number };

/** Each version's year totals by section + Sage code + part, side by side; changed rows first within a
 *  section, biggest change first. Money out and in are both positive (as on the grid). */
export function compareRows(a: Side, b: Side): CompareRow[] {
  const rows = new Map<string, CompareRow>();
  const add = (side: "a" | "b", l: { section: Section; nominalCode: string; partEntityId: number | null; name: string; total: number }) => {
    const key = `${l.section}|${l.nominalCode}|${l.partEntityId ?? ""}`;
    const r = rows.get(key) ?? { key, section: l.section, nominalCode: l.nominalCode, partEntityId: l.partEntityId, names: [], a: 0, b: 0, diff: 0 };
    r[side] = p2(r[side] + l.total);
    if (l.name && !r.names.includes(l.name)) r.names.push(l.name);
    rows.set(key, r);
  };
  for (const [side, s] of [["a", a], ["b", b]] as const) {
    for (const l of s.lines) if (!l.replaced) add(side, l);
    if (s.vatTotal != null) add(side, { section: "tax", nominalCode: "2202", partEntityId: null, name: "VAT (worked out)", total: s.vatTotal });
  }
  const out = [...rows.values()].map(r => ({ ...r, diff: p2(r.b - r.a) }));
  const order = (s: Section) => SECTIONS.indexOf(s);
  return out.sort((x, y) => order(x.section) - order(y.section) || Number(y.diff !== 0) - Number(x.diff !== 0) || Math.abs(y.diff) - Math.abs(x.diff) || x.nominalCode.localeCompare(y.nominalCode));
}

/** Both versions' weekly closing cash on one list of weeks (every week either has, in date order). */
export function lineUp(a: Pick<Side, "dates" | "closing">, b: Pick<Side, "dates" | "closing">) {
  const dates = [...new Set([...a.dates, ...b.dates])].sort();
  const at = (s: Pick<Side, "dates" | "closing">) => { const m = new Map(s.dates.map((d, i) => [d, s.closing[i]])); return dates.map(d => m.get(d) ?? null); };
  return { dates, a: at(a), b: at(b) };
}

/** The week the two versions' cash differs most (by date), or null when they never differ. */
export function biggestGap(dates: string[], a: (number | null)[], b: (number | null)[]) {
  let best: { date: string; a: number; b: number; diff: number } | null = null;
  dates.forEach((d, i) => {
    const x = a[i], y = b[i];
    if (x == null || y == null) return;
    const diff = p2(y - x);
    if (diff !== 0 && (!best || Math.abs(diff) > Math.abs(best.diff))) best = { date: d, a: x, b: y, diff };
  });
  return best as { date: string; a: number; b: number; diff: number } | null;
}
