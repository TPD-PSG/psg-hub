// Finance › Projections (15 Dec 2026, Toby: "a button that i can export a full group report like the exports
// for the individual companies"): the whole group's year as one PDF, any time (the review pack only comes once
// a quarter is over). Each company's headline figures, cash by month for each company and the group, the
// group's P&L by Sage code, its balance sheet and the weekly cash by company (13 weeks a page). No pay.
// 15 Dec 2026 (Toby): money in and out over the year for the group and each company. It's each company's real
// cash added up, so money paid between the group's companies is in both (out of one, into the other).
// 16 Dec 2026 (Toby): employees at the start and end of the year, from each company's staff plan.
import { projectionBrand } from "@/lib/projectionsBrand";
import { buildProjectionPdf, type PdfRow, type PdfTable } from "@/lib/projectionsPdf";
import { groupYear } from "@/lib/projectionsGroup";
import { ASSETS, GROUP_LABELS, type Group, LIABILITIES, LOAN_INTEREST_CODE, LOAN_INTEREST_NAME, MONTH_NAMES, monthOfWeek, weeksInYear } from "@/lib/projectionsPL";
import { londonToday } from "@/lib/today";

const p2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const money = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`;
const sum = (a: number[]) => p2(a.reduce((x, y) => x + y, 0));

export async function groupReportPdf(ye: string, today = londonToday()) {
  const g = await groupYear(ye);
  if (!g.companies.length) return { error: "No company has a projection for this year yet" };
  const tables: PdfTable[] = [];

  const weeks = weeksInYear(g.dates, ye);
  const monthOf = new Map(weeks.map(i => [i, monthOfWeek(g.dates[i], ye)]));
  const addUp = (a: number[]) => { const m = Array(12).fill(0); for (const i of weeks) m[monthOf.get(i)!] += a[i] ?? 0; return m.map(p2); };
  const inM = addUp(g.moneyIn), outM = addUp(g.moneyOut), yearIn = sum(inM), yearOut = sum(outM);
  const byCo = new Map(g.companies.map(c => [c.entityId, { in: sum(addUp(c.moneyIn)), out: sum(addUp(c.moneyOut)), staff: c.employees }]));

  // each company
  const sales = g.pl.sections.find(s => s.key === "sales");
  tables.push({ title: "Each company", note: "Each company's main version for the year. Employees from its staff plan: those paid in April (start) and in March (end).", head: ["Company", "Version", "Employees, start", "Employees, end", "Money in", "Money out", "Sales", "Profit before tax", "Profit after tax", "Cash at the year end", "Net assets at the year end"], widths: [38, 16, 22, 21, 22, 22, 20, 24, 24, 26, 30], rows: [
    ...g.summary.map(s => ({ cells: [s.name, s.label, String(byCo.get(s.entityId)?.staff.start ?? 0), String(byCo.get(s.entityId)?.staff.end ?? 0), byCo.get(s.entityId)?.in ?? 0, byCo.get(s.entityId)?.out ?? 0, s.sales, s.net, s.afterTax, s.cashEnd, s.netAssetsEnd] })),
    { cells: ["Whole group", "", String(g.employees.start), String(g.employees.end), yearIn, yearOut, sales?.total ?? 0, g.pl.netTotal, g.pl.afterTax ?? g.pl.netTotal, g.bs.cash.end, g.bs.net.end], bold: true, rule: true },
  ] });

  // cash by month: each company's cash at the end of each month, then the group's
  const lastOf = (a: number[]) => { const m: (number | null)[] = Array(12).fill(null); for (const i of weeks) m[monthOf.get(i)!] = a[i] ?? null; return m; };
  const net = addUp(g.net);
  tables.push({ title: "Cash by month", note: "Weeks go in the month their Friday is in; with VAT. Money paid between the group's companies is counted out of one and into the other", head: ["", ...MONTH_NAMES, "Year"], widths: [46, ...Array(13).fill(15)], rows: [
    { cells: ["The whole group"], heading: true },
    { cells: ["Money in", ...inM, yearIn] },
    { cells: ["Money out", ...outM, yearOut] },
    { cells: ["Net cash flow", ...net, sum(net)], bold: true, rule: true },
    { cells: ["Money in by company"], heading: true },
    ...g.companies.map(c => { const m = addUp(c.moneyIn); return { cells: [c.name, ...m, sum(m)] }; }),
    { cells: ["Money out by company"], heading: true },
    ...g.companies.map(c => { const m = addUp(c.moneyOut); return { cells: [c.name, ...m, sum(m)] }; }),
    { cells: ["Cash at the end of the month"], heading: true },
    ...g.companies.map(c => ({ cells: [c.name, ...lastOf(c.closing), null] })),
    { cells: ["Whole group", ...lastOf(g.closing), null], bold: true, rule: true },
  ] });

  // the group's P&L by Sage code
  const labels = { sales: "Sales", cos: "Cost of sales", overheads: "Overheads" } as const;
  const P = g.pl, rows: PdfRow[] = [];
  for (const s of P.sections) {
    rows.push({ cells: [labels[s.key]], heading: true });
    for (const r of s.rows) rows.push({ cells: [`${r.code} ${g.nominalNames[r.code] ?? (r.code === LOAN_INTEREST_CODE ? LOAN_INTEREST_NAME : "")}`.trim(), ...r.months, r.total] });
    for (const e of P.extras.filter(x => x.section === s.key)) rows.push({ cells: [`${e.code} ${e.label}`, ...e.months, e.total] });
    rows.push({ cells: [`Total ${labels[s.key].toLowerCase()}`, ...s.months, s.total], bold: true, rule: true });
    if (s.key === "cos") rows.push({ cells: ["Gross profit", ...P.gross, P.grossTotal], bold: true });
  }
  rows.push({ cells: ["Net profit before tax", ...P.net, P.netTotal], bold: true, rule: true });
  if (P.ct) {
    rows.push({ cells: ["2110 Corporation tax (estimate, each company)", ...Array(12).fill(null), P.ct.tax] });
    rows.push({ cells: ["Profit after tax", ...Array(12).fill(null), P.afterTax], bold: true });
  }
  tables.push({ title: "The group's profit and loss", note: "Each company's P&L added up, without VAT; money between the group's companies left out of sales and costs", head: ["Sage code", ...MONTH_NAMES, "Year"], widths: [46, ...Array(13).fill(15)], rows });

  // balance sheet
  const bs = g.bs, bsRows: PdfRow[] = [{ cells: ["Assets"], heading: true }];
  const row = (k: Group) => { const r = bs.rows.find(x => x.group === k); if (r) bsRows.push({ cells: [GROUP_LABELS[k], r.start, r.end] }); };
  ASSETS.forEach(row);
  bsRows.push({ cells: ["Cash at the bank", bs.cash.start, bs.cash.end] });
  bsRows.push({ cells: ["Total assets", bs.assets.start, bs.assets.end], bold: true, rule: true });
  bsRows.push({ cells: ["Liabilities"], heading: true });
  LIABILITIES.forEach(row);
  bsRows.push({ cells: ["Total liabilities", bs.liabilities.start, bs.liabilities.end], bold: true, rule: true });
  bsRows.push({ cells: ["Net assets", bs.net.start, bs.net.end], bold: true, rule: true });
  bsRows.push({ cells: ["Equity"], heading: true });
  row("capital"); row("reserves");
  bsRows.push({ cells: ["Total equity", bs.equity.start, bs.equity.end], bold: true, rule: true });
  tables.push({ title: "The group's balance sheet", note: "Each company's balance sheet added up (not consolidated)", head: ["", "Start of the year", "Year end"], widths: [90, 40, 40], width: 170, rows: bsRows });

  // weekly cash by company, 13 weeks a page
  for (let from = 0; from < g.dates.length; from += 13) {
    const wk = g.dates.slice(from, from + 13).map((_, i) => from + i);
    const pick = (a: number[]) => [...wk.map(i => a[i] ?? 0), ...Array(13 - wk.length).fill(null)];
    const r: PdfRow[] = [];
    for (const c of g.companies) {
      r.push({ cells: [`${c.name} · ${c.label}`], heading: true });
      r.push({ cells: ["Money in", ...pick(c.moneyIn)] });
      r.push({ cells: ["Money out", ...pick(c.moneyOut)] });
      r.push({ cells: ["Cash at the end of the week", ...pick(c.closing)], bold: true });
    }
    r.push({ cells: ["Whole group"], heading: true });
    r.push({ cells: ["Money in", ...pick(g.moneyIn)], rule: true });
    r.push({ cells: ["Money out", ...pick(g.moneyOut)] });
    r.push({ cells: ["Net cash flow", ...pick(g.net)], bold: true });
    r.push({ cells: ["Cash at the end of the week", ...pick(g.closing)], bold: true });
    const head = wk.map(i => new Date(`${g.dates[i]}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
    tables.push({ title: `Weekly cash: weeks ${from + 1}–${from + wk.length}`, note: "Week commencing; each company's real cash, with VAT", head: ["", ...head, ...Array(13 - wk.length).fill("")], widths: [58, ...Array(13).fill(16.5)], rows: r });
  }

  const low = g.lowest;
  const doc = buildProjectionPdf({
    company: "Whole group", year: `Year to ${day(ye)}`, version: "Full year", saved: day(today), brand: await projectionBrand(null),
    title: "full year report", kind: "Group report, made",
    contents: "Contents: each company · cash by month · the group's P&L · the group's balance sheet · weekly cash by company.",
    summary: [
      ["Companies", g.companies.map(c => `${c.name} ${c.label}`).join(", ")],
      ["Employees at the start of the year", String(g.employees.start)],
      ["Employees at the end of the year", String(g.employees.end)],
      ["Cash at the start", money(g.opening)],
      ["Money in over the year", money(yearIn)],
      ["Money out over the year", money(yearOut)],
      ["Lowest point", `${money(low.amount)} (w/c ${day(g.dates[low.week] ?? ye)})`],
      ["Cash at the end", money(g.closing.at(-1) ?? g.opening)],
      ["Group profit before tax", money(g.pl.netTotal)],
      ...(g.pl.afterTax != null ? [["Group profit after tax", money(g.pl.afterTax)] as [string, string]] : []),
    ],
    tables,
  });
  return { doc, file: `Group report ${ye}` };
}
