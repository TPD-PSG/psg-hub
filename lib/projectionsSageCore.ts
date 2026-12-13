// Finance › Projections (13 Dec 2026, Toby: "yes build it"): Sage's own figures against the projection's P&L.
// Reads a Sage 50 export of nominal transactions (Nominal Activity or a transaction list, CSV or Excel): each
// row's nominal code, date and amount (Debit and Credit columns, or one signed Net / Amount column, debit
// positive as Sage has it). A report that puts the code in a heading ("N/C: 4000 …") above its rows works too.
// Only P&L codes (4000 and above) are kept, added up by month. Then sageCompare() sets them against the P&L's
// months that are over. Pure (relative imports only) so tests can use it.
import type { PL } from "./projectionsPL.ts";

export type SageMonths = Record<string, Record<string, number>>; // code → "YYYY-MM" → debit − credit
export type SageRead = { byCode: SageMonths; rows: number; from: string; to: string; skipped: number };
type Cell = string | number | null | undefined;

/** A small CSV reader: quoted fields, commas inside quotes, doubled quotes. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const p2 = (n: number) => Math.round(n * 100) / 100;
const txt = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown): number => {
  if (typeof v === "number") return v;
  const t = txt(v).replace(/[£,\s]/g, "");
  if (!t || t === "-") return 0;
  const neg = /^\(.*\)$/.test(t) || /-$/.test(t);
  const n = Number(t.replace(/[()]/g, "").replace(/-$/, ""));
  return Number.isFinite(n) ? (neg ? -Math.abs(n) : n) : NaN;
};
/** dd/mm/yyyy (or yy), yyyy-mm-dd, an ISO time, or an Excel day number → "YYYY-MM-DD". */
export function dateOf(v: unknown): string | null {
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 86400e3).toISOString().slice(0, 10);
  const t = txt(v);
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[1])));
    return d.getUTCDate() === Number(m[1]) ? d.toISOString().slice(0, 10) : null;
  }
  return null;
}

const CODE_H = /^(n\/?c|nominal( code| a\/c| account)?|a\/c( ref)?|account( code)?|code)$/i;
/** Read a Sage nominal transactions export. */
export function readSageActivity(rows: Cell[][]): SageRead | { error: string } {
  let cols: { code: number; date: number; debit: number; credit: number; net: number } | null = null;
  let heading: string | null = null; // a code from an "N/C: 4000" heading above its rows
  const byCode: SageMonths = {};
  let count = 0, skipped = 0, from = "", to = "";
  for (const r of rows) {
    const cells = r.map(txt);
    if (!cols) {
      const di = cells.findIndex(c => /^date$/i.test(c) || /^(trans(action)?|posting) date$/i.test(c));
      if (di >= 0) {
        const f = (re: RegExp) => cells.findIndex(c => re.test(c));
        const dr = f(/^debits?$/i), cr = f(/^credits?$/i), net = f(/^(net|amount|value|net amount)$/i);
        if ((dr >= 0 && cr >= 0) || net >= 0) { cols = { code: f(CODE_H), date: di, debit: dr, credit: cr, net }; continue; }
      }
    }
    const nc = cells.join(" ").match(/\bN\/?C\b\s*:?\s*(\d{4,8})\b/i) ?? cells.join(" ").match(/^\s*(?:Nominal\s*(?:Code|A\/C)?\s*:?\s*)(\d{4,8})\b/i);
    if (nc && (!cols || cols.code < 0)) { heading = nc[1]; continue; }
    if (!cols) continue;
    const code = cols.code >= 0 ? cells[cols.code] : heading;
    const day = dateOf(r[cols.date]);
    if (!code || !/^\d{4,8}$/.test(code) || !day) { if (day || (code && /^\d{4,8}$/.test(code))) skipped++; continue; }
    const amount = cols.debit >= 0 && cols.credit >= 0 ? num(r[cols.debit]) - num(r[cols.credit]) : num(r[cols.net]);
    if (Number.isNaN(amount)) { skipped++; continue; }
    if (code.slice(0, 4) < "4000") continue; // balance sheet codes aren't in the P&L
    const ym = day.slice(0, 7), key = code.slice(0, 4);
    (byCode[key] ??= {})[ym] = p2((byCode[key][ym] ?? 0) + amount);
    count++;
    if (!from || day < from) from = day;
    if (day > to) to = day;
  }
  if (!cols) return { error: "Couldn't find the columns. Export Sage's Nominal Activity (or a transaction list) as a CSV with Date, N/C and Debit and Credit (or Net) columns." };
  if (!count) return { error: "That file has no P&L transactions (Sage codes 4000 and above) in it." };
  return { byCode, rows: count, from, to, skipped };
}

/** The projection's months ("YYYY-MM", first to twelfth) for a year ending yearEnd. */
export function yearMonths(yearEnd: string) {
  const end = new Date(`${yearEnd}T00:00:00Z`);
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11 + i, 1)).toISOString().slice(0, 7));
}

/** Sage against the P&L for the whole months Sage covers (those ending on or before its last date). In the
 *  P&L's own signs: sales and costs both positive, income codes from Sage's credits, costs from its debits. */
export function sageCompare(pl: PL, s: { byCode: SageMonths; to: string }, yearEnd: string) {
  const months = yearMonths(yearEnd);
  const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const n = months.filter(m => lastDay(m) <= s.to).length;
  const sign = (code: string) => (code < "5000" ? -1 : 1);
  const sageFor = (code: string, i: number) => p2(sign(code) * (s.byCode[code]?.[months[i]] ?? 0));
  const projRows = new Map<string, { section: "sales" | "cos" | "overheads"; months: number[] }>();
  for (const sec of pl.sections) for (const r of sec.rows) projRows.set(r.code, { section: sec.key, months: r.months });
  for (const e of pl.extras) if (/^\d{4}$/.test(e.code)) { const had = projRows.get(e.code); projRows.set(e.code, { section: e.section, months: had ? had.months.map((x, i) => x + (e.months[i] ?? 0)) : e.months }); }
  const sectionOf = (code: string) => (code < "5000" ? "sales" : code < "7000" ? "cos" : "overheads") as "sales" | "cos" | "overheads";
  const codes = [...new Set([...projRows.keys(), ...Object.keys(s.byCode)])].sort();
  const upTo = (a: number[]) => p2(a.slice(0, n).reduce((x, y) => x + y, 0));
  const rows = codes.map(code => {
    const p = projRows.get(code);
    const sage = p2(Array.from({ length: n }, (_, i) => sageFor(code, i)).reduce((x, y) => x + y, 0));
    const projected = p ? upTo(p.months) : 0;
    return { code, section: p?.section ?? sectionOf(code), projected, sage, diff: p2(sage - projected) };
  }).filter(r => Math.round(r.projected) !== 0 || Math.round(r.sage) !== 0);
  const tot = (sec: string, k: "projected" | "sage") => p2(rows.filter(r => r.section === sec).reduce((t, r) => t + r[k], 0));
  const totals = (k: "projected" | "sage") => { const sales = tot("sales", k), cos = tot("cos", k), overheads = tot("overheads", k); return { sales, cos, overheads, net: p2(sales - cos - overheads) }; };
  const byMonth = months.slice(0, n).map((m, i) => {
    const pr = (sec: "sales" | "cos" | "overheads") => p2([...projRows.values()].filter(r => r.section === sec).reduce((t, r) => t + (r.months[i] ?? 0), 0));
    const sg = (sec: string) => p2(codes.filter(c => (projRows.get(c)?.section ?? sectionOf(c)) === sec).reduce((t, c) => t + sageFor(c, i), 0));
    return { month: m, projected: p2(pr("sales") - pr("cos") - pr("overheads")), sage: p2(sg("sales") - sg("cos") - sg("overheads")) };
  });
  return { months: n, through: n ? lastDay(months[n - 1]) : null, rows, projected: totals("projected"), sage: totals("sage"), byMonth };
}
