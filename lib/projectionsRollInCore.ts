// Finance › Projections (13 Dec 2026, Toby: "do all of them"): rolling the real figures in. For the weeks
// that are over, each line's figures are replaced by the real money on its Sage code (the first line on a
// code takes it all; other lines on that code, and lines with no real money, get £0 for those weeks). Real
// money on a code with no line gets a new line; money not coded yet goes on 9998 (Suspense). VAT paid or
// refunded goes on one 2202 line (refunds as minus), which counts for the real weeks in place of the
// worked-out VAT. The weeks still to come stay as they were. A line whose weeks change becomes typed
// (percentage lines always do, as the lines they follow have changed). Pure: tests import it directly.
import type { Movement } from "./projectionsActualsCore.ts";
import { weekOf } from "./projectionsHubCore.ts";

const p2 = (n: number) => Math.round(n * 100) / 100;
const IN_SECTIONS = new Set(["income", "other_in"]);
export const SUSPENSE = "9998";
export const VAT = "2202";

export type RollLine = { id: number; section: string; code: string; rule: string; amounts: number[]; sortOrder: number };
export type RollAdd = { section: string; dir: "in" | "out"; code: string; vat: boolean; amounts: number[] };

/** The section a new line goes in, from its direction and Sage code. */
export function sectionFor(dir: "in" | "out", code: string): string {
  const n = Number(code);
  if (dir === "in") return n >= 4000 && n < 5000 ? "income" : "other_in";
  if (code === VAT || (n >= 2100 && n < 2300)) return "tax";
  if (n < 1000) return "investment";
  if (n >= 2000 && n < 3000) return "debt";
  if (n >= 5000 && n < 7000) return "cost_of_sales";
  return "overhead";
}

/** n = how many weeks are over. lines: every line with its whole year's weekly figures as worked out now. */
export function rollIn(dates: string[], n: number, lines: RollLine[], moves: Movement[]) {
  const W = dates.length;
  n = Math.max(0, Math.min(n, W));
  const real = new Map<string, number[]>(); // "dir|code" → the real weeks
  const add = (k: string, w: number, x: number) => { const a = real.get(k) ?? Array(n).fill(0); a[w] = p2(a[w] + x); real.set(k, a); };
  const uncoded = { in: 0, out: 0 };
  for (const m of moves) {
    const w = weekOf(dates, m.date);
    if (w < 0 || w >= n) continue;
    if (m.code === VAT) { add(`out|${VAT}`, w, m.dir === "out" ? m.amount : -m.amount); continue; }
    const code = m.code ?? SUSPENSE;
    if (m.code == null) uncoded[m.dir] = p2(uncoded[m.dir] + m.amount);
    add(`${m.dir}|${code}`, w, m.amount);
  }
  const dirOf = (l: RollLine): "in" | "out" => (IN_SECTIONS.has(l.section) ? "in" : "out");
  const keyOf = (l: RollLine) => (l.code === VAT && l.section === "tax" ? `out|${VAT}` : `${dirOf(l)}|${l.code}`);
  const order = [...lines].filter(l => l.id > 0).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const used = new Set<string>();
  const changes = new Map<number, number[]>();
  for (const l of order) {
    const k = keyOf(l);
    const r = !used.has(k) ? real.get(k) : undefined;
    if (r) used.add(k);
    const next = l.amounts.map((x, i) => (i < n ? (r ? r[i] : 0) : x));
    const same = next.every((x, i) => Math.abs(x - (l.amounts[i] ?? 0)) < 0.005);
    if (!same || (l.rule === "percent" && n > 0)) changes.set(l.id, next.map(p2));
  }
  const added: RollAdd[] = [];
  for (const [k, r] of real) {
    if (used.has(k) || r.every(x => !x)) continue;
    const [dir, code] = k.split("|") as ["in" | "out", string];
    const section = sectionFor(dir, code);
    added.push({ section, dir, code, vat: code !== SUSPENSE && ["income", "cost_of_sales", "overhead"].includes(section), amounts: [...r, ...Array(W - n).fill(0)] });
  }
  return { weeks: n, through: n ? dates[n - 1] : null, changes, added, uncoded };
}
