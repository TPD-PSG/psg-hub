// Finance › Projections (13 Dec 2026, Toby: "yes build it"): the Actual so far, Purchase tests and Compare
// tabs as tables, for the Excel and PDF downloads. Each table is a title, a note, a heading row and rows (as
// lib/projectionsPdf.ts draws them); the Excel download makes a sheet of each. No pay in any of them.
// sideOf() is shared with the compare route (app/api/finance/projections/compare/route.ts).
import { prisma } from "@/lib/prisma";
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { projectionCompanies } from "@/lib/projectionsData";
import { actualsFor } from "@/lib/projectionsActuals";
import { sageFor } from "@/lib/projectionsSage";
import { testAnswer } from "@/lib/projectionsIdeaApi";
import { compareRows, lineUp, biggestGap, type Side } from "@/lib/projectionsCompare";
import { SECTION_LABELS, type Section } from "@/lib/projectionsCore";
import type { PdfRow, PdfTable } from "@/lib/projectionsPdf";
import { accountsOf, gridOf, loadVersion, type LoadedVersion } from "@/lib/projectionsVersion";

const p2 = (n: number) => Math.round(n * 100) / 100;
const sum = (a: number[]) => p2(a.reduce((x, y) => x + y, 0));
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const WAY = { once: "Paid at once", deposit: "Deposit, then the rest", finance: "Finance / hire purchase" } as const;

/** One version, ready to compare: its lines' year totals and weekly closing cash, and its headline figures. */
export async function sideOf(v: LoadedVersion) {
  const grid = gridOf(v);
  const acc = await accountsOf(v, grid);
  const byId = new Map(grid.lines.map(l => [l.id, l]));
  const side: Side = {
    dates: grid.dates, closing: grid.closing, vatTotal: grid.vat ? grid.vat.total : null,
    lines: v.lines.map(l => ({ section: l.section as Section, dir: l.dir === "in" ? "in" : "out", nominalCode: l.nominalCode, partEntityId: l.partEntityId ?? v.projection.entityId, name: l.name, total: byId.get(l.id)?.total ?? 0, replaced: byId.get(l.id)?.replaced ?? false })),
  };
  const summary = {
    id: v.id, label: v.label, number: v.number, createdAt: v.createdAt.toISOString(), weeks: grid.dates.length, firstWeek: grid.dates[0] ?? null,
    opening: v.openingBalance, moneyIn: sum(grid.moneyIn), moneyOut: sum(grid.moneyOut), lowest: { ...grid.lowest, date: grid.dates[grid.lowest.week] ?? null }, yearEnd: grid.yearEnd,
    profit: acc.pl.all.netTotal, afterTax: acc.pl.all.afterTax, staff: v.staff.length, ideas: v.ideas.filter(i => !i.appliedAt).length,
  };
  return { side, summary };
}

/** Actual so far: the weeks that are over, by month and by Sage code, and the cash from the real bank balance. */
export async function actualsTables(v: LoadedVersion, today?: string): Promise<PdfTable[]> {
  const grid = gridOf(v);
  const a = await actualsFor(v, grid, today);
  if (!a.weeks) return [{ title: "Actual so far", note: "No weeks are over yet", head: [""], widths: [1], rows: [{ cells: ["None of this version's weeks are over yet, so there's nothing to set against it."] }] }];
  const note = `Weeks to w/c ${day(a.through!)} · from the Hub's records and the Wise feed · with VAT`;
  const months: PdfRow[] = a.months.map(m => ({ cells: [monthName(m.month), m.projIn, m.actIn, p2(m.actIn - m.projIn), m.projOut, m.actOut, p2(m.actOut - m.projOut)] }));
  const t = a.totals;
  months.push({ cells: ["So far", t.projIn, t.actIn, p2(t.actIn - t.projIn), t.projOut, t.actOut, p2(t.actOut - t.projOut)], bold: true, rule: true });
  if (a.unmatched.count) months.push({ cells: [`Not on a Sage code: ${a.unmatched.count} (in ${Math.round(a.unmatched.in).toLocaleString("en-GB")}, out ${Math.round(a.unmatched.out).toLocaleString("en-GB")})`] });
  if (a.cash) {
    months.push({ cells: ["Cash from the real bank balance"], heading: true });
    months.push({ cells: [`Bank on ${day(a.cash.asOf)}`, null, a.cash.amount, a.cash.projectedAtBank == null ? null : p2(a.cash.amount - a.cash.projectedAtBank)] });
    months.push({ cells: ["Year end, from the bank balance on", a.cash.projectedYearEnd, a.cash.yearEnd, a.cash.projectedYearEnd == null ? null : p2(a.cash.yearEnd - a.cash.projectedYearEnd)] });
    months.push({ cells: [`Lowest point after that (w/c ${day(grid.dates[a.cash.lowest.week])})`, null, a.cash.lowest.amount] });
  }
  const codes: PdfRow[] = [];
  for (const dir of ["in", "out"] as const) {
    const rows = a.rows.filter(r => r.dir === dir);
    if (!rows.length) continue;
    codes.push({ cells: [dir === "in" ? "Money in" : "Money out"], heading: true });
    for (const r of rows) codes.push({ cells: [r.code ? `${r.code} ${r.name ?? ""}`.trim() : "Not on a Sage code", r.projected, r.actual, r.diff] });
  }
  return [
    { title: "Actual so far: by month", note, head: ["Month", "Projected in", "Actual in", "Difference", "Projected out", "Actual out", "Difference"], widths: [70, 30, 30, 30, 30, 30, 30], rows: months },
    { title: "Actual so far: by Sage code", note, head: ["Sage code", "Projected", "Actual", "Difference"], widths: [100, 35, 35, 35], width: 205, rows: codes },
  ];
}

/** From Sage: the uploaded Sage figures against the P&L, for the whole months they cover. */
export async function sageTables(v: LoadedVersion): Promise<PdfTable[]> {
  const s = await sageFor(v);
  if (!s || !s.months) return [];
  const labels = { sales: "Sales", cos: "Cost of sales", overheads: "Overheads" } as const;
  const rows: PdfRow[] = [];
  for (const sec of ["sales", "cos", "overheads"] as const) {
    const rs = s.rows.filter(r => r.section === sec);
    if (!rs.length) continue;
    rows.push({ cells: [labels[sec]], heading: true });
    for (const r of rs) rows.push({ cells: [`${r.code} ${r.name ?? ""}`.trim(), r.projected, r.sage, r.diff] });
    rows.push({ cells: [`Total ${labels[sec].toLowerCase()}`, s.projected[sec], s.sage[sec], p2(s.sage[sec] - s.projected[sec])], bold: true, rule: true });
  }
  rows.push({ cells: ["Profit before tax", s.projected.net, s.sage.net, p2(s.sage.net - s.projected.net)], bold: true, rule: true });
  rows.push({ cells: ["By month"], heading: true });
  for (const m of s.byMonth) rows.push({ cells: [`Profit, ${monthName(m.month)}`, m.projected, m.sage, p2(m.sage - m.projected)] });
  return [{ title: "From Sage: against the P&L", note: `${s.file}, to ${day(s.to)} · ${s.months} whole month${s.months === 1 ? "" : "s"} · without VAT; Sage counts invoices when dated`,
    head: ["Sage code", "Projected", "Sage", "Difference"], widths: [100, 35, 35, 35], width: 205, rows }];
}

/** Purchase tests: the cash as it is and with the ideas switched on, and each idea on its own. */
export async function ideasTables(v: LoadedVersion): Promise<PdfTable[]> {
  if (!v.ideas.length) return [];
  const t = testAnswer(v);
  const names = new Map((await nominalList(await bookOfEntity(v.projection.entityId), true)).map(n => [n.code, n.name]));
  const at = (w: number) => (t.dates[w] ? day(t.dates[w]) : "");
  const rows: PdfRow[] = [
    { cells: ["As it is", null, null, null, null, t.base.lowest.amount, at(t.base.lowest.week), t.base.yearEnd], bold: true },
    ...(t.anyOn ? [{ cells: ["With the ideas switched on", null, null, null, null, t.with.lowest.amount, at(t.with.lowest.week), t.with.yearEnd], bold: true } as PdfRow] : []),
    { cells: ["Each idea on its own"], heading: true },
  ];
  for (const i of t.ideas) {
    const state = i.appliedAt ? "added to the plan" : i.on ? "on" : "off";
    rows.push({ cells: [`${i.name} (${state}) · ${i.nominalCode} ${names.get(i.nominalCode) ?? ""} · ${WAY[i.way]}`.trim(), i.price, i.effect.inYear, i.effect.afterYear, i.effect.interest, i.effect.lowest.amount, at(i.effect.lowest.week), i.effect.yearEnd] });
  }
  return [{
    title: "Purchase tests", note: t.warnBelow ? `Warn below £${Math.round(t.warnBelow).toLocaleString("en-GB")} · nothing here is in the cash unless added to the plan` : "Nothing here is in the cash unless added to the plan",
    head: ["Idea", "Price", "Paid this year", "Paid after", "Interest", "Lowest cash", "Week", "Year end"], widths: [95, 22, 24, 22, 20, 24, 24, 24], rows,
  }];
}

/** Compare with another version of the same year (by default the one saved before this). */
export async function compareTables(v: LoadedVersion, otherId?: number | null): Promise<PdfTable[]> {
  const other = otherId
    ? await prisma.projectionVersion.findFirst({ where: { id: otherId, projectionId: v.projectionId }, select: { id: true } })
    : await prisma.projectionVersion.findFirst({ where: { projectionId: v.projectionId, number: { lt: v.number } }, orderBy: { number: "desc" }, select: { id: true } });
  const ov = other && other.id !== v.id ? await loadVersion(other.id) : null;
  if (!ov) return [];
  const [A, B] = [await sideOf(v), await sideOf(ov)];
  const cash = lineUp(A.side, B.side);
  const gap = biggestGap(cash.dates, cash.a, cash.b);
  const [nominals, companies] = await Promise.all([nominalList(await bookOfEntity(v.projection.entityId), true), projectionCompanies()]);
  const names = new Map(nominals.map(n => [n.code, n.name]));
  const parts = new Map((companies.find(c => c.id === v.projection.entityId)?.parts ?? []).map(p => [p.id, p.name]));
  const a = A.summary, b = B.summary;
  const line = (label: string, x: number | null, y: number | null): PdfRow => ({ cells: [label, x, y, x != null && y != null ? p2(x - y) : null] });
  const rows: PdfRow[] = [
    { cells: ["Headline figures"], heading: true },
    line("Cash at the start", a.opening, b.opening), line("Money in", a.moneyIn, b.moneyIn), line("Money out", a.moneyOut, b.moneyOut),
    line("Lowest point", a.lowest.amount, b.lowest.amount), line("Cash after the last week", a.yearEnd, b.yearEnd),
    line("P&L profit before tax", a.profit, b.profit), line("Profit after tax", a.afterTax, b.afterTax),
  ];
  if (gap) rows.push({ cells: [`Furthest apart: w/c ${day(gap.date)}`, gap.a, gap.b, p2(gap.a - gap.b)] });
  const changed = compareRows(A.side, B.side).filter(r => Math.round(r.diff) !== 0);
  const sections = [...new Set(changed.map(r => r.section))];
  for (const s of sections) {
    rows.push({ cells: [SECTION_LABELS[s]], heading: true });
    for (const r of changed.filter(x => x.section === s)) {
      const part = parts.size > 1 && r.partEntityId ? ` · ${parts.get(r.partEntityId) ?? ""}` : "";
      rows.push({ cells: [`${r.nominalCode} ${names.get(r.nominalCode) ?? r.names.join(", ")}${part}`, r.a, r.b, r.diff] });
    }
  }
  if (!changed.length) rows.push({ cells: ["No Sage code's year total is different."] });
  return [{ title: `Compared with ${ov.label}`, note: `This version (${v.label}) against ${ov.label}, saved ${day(ov.createdAt.toISOString().slice(0, 10))} · year totals, with VAT where the line has it`,
    head: ["", v.label, ov.label, "Difference"], widths: [110, 35, 35, 35], width: 215, rows }];
}

/** All three, in the order the tabs are in. */
export async function extraTables(v: LoadedVersion, opts: { compare?: number | null; today?: string } = {}) {
  return [...await actualsTables(v, opts.today), ...await sageTables(v), ...await ideasTables(v), ...await compareTables(v, opts.compare)];
}
