// Finance › Projections (13 Dec 2026, extras): a version's PDF — summary, cash by month, the P&L, the
// balance sheet and the weekly cash grid (13 weeks a page). Pay in the staff plan is never put in it.
// 13 Dec 2026: then Actual so far, Purchase tests and Compare (lib/projectionsExtras.ts).
import { projectionBrand } from "@/lib/projectionsBrand";
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { SECTIONS, SECTION_LABELS } from "@/lib/projectionsCore";
import { monthlyCash } from "@/lib/projectionsMonthly";
import { ASSETS, GROUP_LABELS, LIABILITIES, LOAN_INTEREST_CODE, LOAN_INTEREST_NAME, MONTH_NAMES } from "@/lib/projectionsPL";
import { buildProjectionPdf, type PdfRow, type PdfTable } from "@/lib/projectionsPdf";
import { accountsOf, gridOf, settingsOf, startMonthOf, type LoadedVersion } from "@/lib/projectionsVersion";
import { extraTables } from "@/lib/projectionsExtras";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const day = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const pounds = (n: number) => `${n < 0 ? "−" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`;

export async function projectionPdf(v: LoadedVersion, opts: { compare?: number | null } = {}) {
  const grid = gridOf(v);
  const { pl, bs, earned } = await accountsOf(v, grid);
  const names = new Map((await nominalList(await bookOfEntity(v.projection.entityId), true)).map(n => [n.code, n.name]));
  const ye = v.projection.yearEnd.toISOString().slice(0, 10);
  const mc = monthlyCash(grid, ye);
  const tables: PdfTable[] = [];
  const outSec = (s: string) => s !== "income" && s !== "other_in";
  // a projection that starts part-way through the year (16 Dec 2026) only shows its weeks and months from the start
  const start = settingsOf(v).startWeek, fm = startMonthOf(v.projection.startsFrom);

  // cash by month
  const cashRows: PdfRow[] = [];
  for (const inOut of [false, true]) {
    cashRows.push({ cells: [inOut ? "Money out" : "Money in"], heading: true });
    for (const s of mc.sections.filter(x => outSec(x.section) === inOut && x.months.some(Boolean))) cashRows.push({ cells: [SECTION_LABELS[s.section as (typeof SECTIONS)[number]], ...s.months, sum(s.months)] });
    const t = inOut ? mc.moneyOut : mc.moneyIn;
    cashRows.push({ cells: [`Total money ${inOut ? "out" : "in"}`, ...t, sum(t)], bold: true, rule: true });
  }
  cashRows.push({ cells: ["Net cash flow", ...mc.net, sum(mc.net)], bold: true, rule: true });
  cashRows.push({ cells: ["Cash at the start of the month", ...mc.opening, null] });
  cashRows.push({ cells: ["Cash at the end of the month", ...mc.closing, null], bold: true });
  tables.push({ title: "Cash by month", note: mc.left ? `${mc.left} week${mc.left === 1 ? "" : "s"} after the year end not included` : undefined, head: ["", ...MONTH_NAMES, "Year"], widths: [46, ...Array(13).fill(15)], rows: cashRows });

  // P&L
  const labels = { sales: "Sales", cos: "Cost of sales", overheads: "Overheads" } as const;
  const plTable = (P: typeof pl.all) => {
  const plRows: PdfRow[] = [];
  for (const s of P.sections) {
    plRows.push({ cells: [labels[s.key]], heading: true });
    for (const r of s.rows) plRows.push({ cells: [`${r.code} ${names.get(r.code) ?? (r.code === LOAN_INTEREST_CODE ? LOAN_INTEREST_NAME : "")}`.trim(), ...r.months, r.total] });
    for (const e of P.extras.filter(x => x.section === s.key)) plRows.push({ cells: [`${e.code} ${e.label}`, ...e.months, e.total] });
    plRows.push({ cells: [`Total ${labels[s.key].toLowerCase()}`, ...s.months, s.total], bold: true, rule: true });
    if (s.key === "cos") plRows.push({ cells: ["Gross profit", ...P.gross, P.grossTotal], bold: true });
  }
  plRows.push({ cells: ["Net profit before tax", ...P.net, P.netTotal], bold: true, rule: true });
  if (P.ct) {
    plRows.push({ cells: ["2110 Corporation tax (estimate)", ...Array(12).fill(null), P.ct.tax] });
    plRows.push({ cells: ["Profit after tax", ...Array(12).fill(null), P.afterTax], bold: true });
  }
  return plRows;
  };
  tables.push({ title: "Profit and loss", note: "Without VAT, counted when paid", head: ["Sage code", ...MONTH_NAMES, "Year"], widths: [46, ...Array(13).fill(15)], rows: plTable(pl.all) });
  // counted when earned (14 Dec 2026), when the days are set
  if (earned) tables.push({
    title: "Profit and loss, counted when earned",
    note: `Without VAT · clients pay in ${earned.sales.days} days, we pay in ${earned.costs.days} · sales earned ${pounds(earned.sales.earned)}, costs ${pounds(earned.costs.earned)}`,
    head: ["Sage code", ...MONTH_NAMES, "Year"], widths: [46, ...Array(13).fill(15)], rows: plTable(earned.pl),
  });

  // balance sheet
  const bsRows: PdfRow[] = [{ cells: ["Assets"], heading: true }];
  const g = (k: (typeof ASSETS)[number] | (typeof LIABILITIES)[number] | "capital" | "reserves") => { const r = bs.rows.find(x => x.group === k)!; bsRows.push({ cells: [GROUP_LABELS[k], r.start, r.end] }); };
  ASSETS.forEach(g);
  bsRows.push({ cells: ["Cash at the bank", bs.cash.start, bs.cash.end] });
  bsRows.push({ cells: ["Total assets", bs.assets.start, bs.assets.end], bold: true, rule: true });
  bsRows.push({ cells: ["Liabilities"], heading: true });
  LIABILITIES.forEach(g);
  bsRows.push({ cells: ["Total liabilities", bs.liabilities.start, bs.liabilities.end], bold: true, rule: true });
  bsRows.push({ cells: ["Net assets", bs.net.start, bs.net.end], bold: true, rule: true });
  bsRows.push({ cells: ["Equity"], heading: true });
  g("capital"); g("reserves");
  bsRows.push({ cells: ["Total equity", bs.equity.start, bs.equity.end], bold: true, rule: true });
  tables.push({ title: "Balance sheet", head: ["", "Start of the year", "Year end"], widths: [90, 40, 40], width: 170, rows: bsRows });

  // weekly cash, 13 weeks a page
  const byLine = new Map(grid.lines.map(l => [l.id, l]));
  for (let from = start; from < grid.dates.length; from += 13) {
    const wk = grid.dates.slice(from, from + 13).map((_, i) => from + i);
    const pick = (a: number[]) => wk.map(i => a[i] ?? 0);
    const rows: PdfRow[] = [];
    for (const sec of SECTIONS) {
      const ls = v.lines.filter(l => l.section === sec && !byLine.get(l.id)?.replaced);
      const t = grid.sections.find(x => x.section === sec)!;
      const ctAuto = sec === "tax" ? byLine.get(-1) : undefined;
      if (!ls.length && !(sec === "tax" && grid.vat) && !ctAuto) continue;
      rows.push({ cells: [SECTION_LABELS[sec]], heading: true });
      for (const l of ls) rows.push({ cells: [`${l.nominalCode} ${l.name}`, ...pick(byLine.get(l.id)!.amounts)] });
      if (sec === "tax" && grid.vat) rows.push({ cells: ["2202 VAT, worked out", ...pick(grid.vat.amounts)] });
      if (ctAuto) rows.push({ cells: ["2110 Last year's corporation tax", ...pick(ctAuto.amounts)] });
      rows.push({ cells: [`Total ${SECTION_LABELS[sec].toLowerCase()}`, ...pick(t.amounts)], bold: true, rule: true });
    }
    rows.push({ cells: ["Money in", ...pick(grid.moneyIn)], bold: true, rule: true });
    rows.push({ cells: ["Money out", ...pick(grid.moneyOut)], bold: true });
    rows.push({ cells: ["Cash at the end of the week", ...pick(grid.closing)], bold: true, rule: true });
    const head = wk.map(i => new Date(`${grid.dates[i]}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }));
    tables.push({ title: `Weekly cash: weeks ${from - start + 1}–${from - start + wk.length}`, note: "Week commencing; with VAT where the line has it", head: ["Line", ...head], widths: [58, ...Array(13).fill(16.5)], rows: rows.map(r => ({ ...r, cells: r.heading ? r.cells : [...r.cells, ...Array(13 - wk.length).fill(null)] })) });
  }

  // monthly tables: leave out the months before the start
  if (fm) for (const t of tables) if (t.head[1] === MONTH_NAMES[0] && t.head.length === 14) {
    t.head = [t.head[0], ...t.head.slice(1 + fm)];
    t.widths = [t.widths[0] + 15 * fm * 0.4, ...Array(13 - fm).fill(15 + (15 * fm * 0.6) / (13 - fm))];
    t.rows = t.rows.map(row => (row.heading ? row : { ...row, cells: [row.cells[0], ...row.cells.slice(1 + fm)] }));
  }

  tables.push(...await extraTables(v, opts));

  const doc = buildProjectionPdf({
    company: v.projection.entity.name, year: `Year to ${day(ye)}`, version: v.label, saved: day(v.createdAt), brand: await projectionBrand(v.projection.entityId),
    summary: [
      [start ? `Cash on ${day(v.projection.startsFrom!)}` : "Cash at the start", pounds(v.openingBalance)],
      ["Money in over the year", pounds(sum(mc.moneyIn))],
      ["Money out over the year", pounds(sum(mc.moneyOut))],
      ["Lowest point", `${pounds(grid.lowest.amount)} (w/c ${day(grid.dates[grid.lowest.week] ?? ye)})`],
      ["Cash at the year end", pounds(mc.closing.filter((x): x is number => x != null).at(-1) ?? grid.yearEnd)],
      ...(mc.left ? [[`Cash after the last week (w/c ${day(grid.dates.at(-1)!)})`, pounds(grid.yearEnd)] as [string, string]] : []),
      ["P&L profit before tax", pounds(pl.all.netTotal)],
      ...(pl.all.afterTax != null ? [["Profit after tax", pounds(pl.all.afterTax)] as [string, string]] : []),
    ],
    tables,
  });
  return doc;
}
