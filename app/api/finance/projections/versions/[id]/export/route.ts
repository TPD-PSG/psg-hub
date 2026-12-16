// Finance › Projections stage 3 (13 Dec 2026): download a version as an Excel workbook — the weekly cash,
// the monthly P&L and the balance sheet. Pay in the staff plan is never put in the file.
// 13 Dec 2026: also a sheet each for Actual so far, Purchase tests and Compare (?compare=<id>, else the
// version before), from lib/projectionsExtras.ts.
import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requireProjections } from "@/lib/projectionsAccess";
import { bookOfEntity, nominalList } from "@/lib/nominalCodes";
import { SECTIONS, SECTION_LABELS } from "@/lib/projectionsCore";
import { GROUP_LABELS, ASSETS, LIABILITIES, LOAN_INTEREST_CODE, LOAN_INTEREST_NAME, MONTH_NAMES } from "@/lib/projectionsPL";
import { accountsOf, gridOf, loadVersion, parseArr, positiveId, settingsOf, startMonthOf } from "@/lib/projectionsVersion";
import { extraTables } from "@/lib/projectionsExtras";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const MONEY = '#,##0;[Red]-#,##0;"-"';

export async function GET(req: NextRequest, ctx: Ctx) {
  const who = await requireProjections();
  if ("error" in who) return who.error;
  const id = Number((await ctx.params).id);
  const v = Number.isInteger(id) && id > 0 ? await loadVersion(id) : null;
  if (!v) return NextResponse.json({ error: "That version isn't there any more" }, { status: 404 });
  const grid = gridOf(v);
  const { pl, bs } = await accountsOf(v, grid);
  const names = new Map((await nominalList(await bookOfEntity(v.projection.entityId), true)).map(n => [n.code, n.name]));
  const ye = v.projection.yearEnd.toISOString().slice(0, 10);
  const title = `${v.projection.entity.name} · Year to ${ye} · ${v.label}`;
  const wb = new ExcelJS.Workbook();
  wb.creator = "PSG Hub";
  const bold = (r: ExcelJS.Row) => { r.font = { bold: true }; };
  // a projection that starts part-way through the year (16 Dec 2026) only shows its weeks and months from the start
  const from = settingsOf(v).startWeek, fm = startMonthOf(v.projection.startsFrom);
  const w = (a: (number | null)[]) => a.slice(from), m = (a: (number | null)[]) => a.slice(fm);

  // Weekly cash
  const cash = wb.addWorksheet("Cashflow");
  cash.addRow([title]).font = { bold: true, size: 13 };
  cash.addRow(["Figures include VAT where the line does."]);
  bold(cash.addRow(["Sage code", "Line", "Year", ...grid.dates.slice(from).map(d => new Date(`${d}T00:00:00Z`))]));
  cash.getRow(3).eachCell((c, n) => { if (n > 3) c.numFmt = "dd mmm"; });
  // week notes (16 Dec 2026) on each week's date
  const wn = parseArr<{ label: string; week: number; text: string }>(v.weekNotes, []);
  for (const n of wn) if (n.week >= from) { const c = cash.getRow(3).getCell(4 + n.week - from); c.note = [typeof c.note === "string" ? c.note : "", `${n.label}: ${n.text}`].filter(Boolean).join("\n"); }
  const byLine = new Map(grid.lines.map(l => [l.id, l]));
  for (const sec of SECTIONS) {
    const ls = v.lines.filter(l => l.section === sec);
    const t = grid.sections.find(x => x.section === sec)!;
    const ctAuto = sec === "tax" ? byLine.get(-1) : undefined;
    if (!ls.length && !(sec === "tax" && grid.vat) && !ctAuto) continue;
    bold(cash.addRow(["", SECTION_LABELS[sec].toUpperCase()]));
    for (const l of ls) { const g = byLine.get(l.id)!; if (!g.replaced) { const r = cash.addRow([l.nominalCode, l.name, g.total, ...w(g.amounts)]); if (l.note) r.getCell(2).note = l.note;
      let cn: Record<string, string> = {}; try { cn = JSON.parse(l.cellNotes ?? "{}") ?? {}; } catch { cn = {}; }
      for (const [wk, t] of Object.entries(cn)) if (Number(wk) >= from) r.getCell(4 + Number(wk) - from).note = t; } }
    if (sec === "tax" && grid.vat) cash.addRow(["2202", "VAT, worked out", grid.vat.total, ...w(grid.vat.amounts)]);
    if (ctAuto) cash.addRow(["2110", "Last year's corporation tax (paid automatically)", ctAuto.total, ...w(ctAuto.amounts)]);
    bold(cash.addRow(["", `Total ${SECTION_LABELS[sec].toLowerCase()}`, t.total, ...w(t.amounts)]));
  }
  cash.addRow([]);
  const tot = (a: number[]) => a.reduce((x, y) => x + y, 0);
  bold(cash.addRow(["", "Money in", tot(grid.moneyIn), ...w(grid.moneyIn)]));
  bold(cash.addRow(["", "Money out", tot(grid.moneyOut), ...w(grid.moneyOut)]));
  bold(cash.addRow(["", "Net cash flow", tot(grid.net), ...w(grid.net)]));
  cash.addRow(["", "Cash at the start of the week", null, ...w(grid.opening)]);
  bold(cash.addRow(["", "Cash at the end of the week", grid.yearEnd, ...w(grid.closing)]));
  cash.columns.forEach((c, i) => { c.width = i === 1 ? 34 : i === 0 ? 10 : 11; if (i >= 2) c.numFmt = MONEY; });
  cash.views = [{ state: "frozen", xSplit: 3, ySplit: 3 }];

  // Monthly P&L
  const p = wb.addWorksheet("P&L");
  p.addRow([title]).font = { bold: true, size: 13 };
  p.addRow(["Counted when paid, without VAT."]);
  const plHead = p.addRow(["Sage code", "", ...MONTH_NAMES.slice(fm), "Year"]);
  bold(plHead);
  // P&L notes (16 Dec 2026): on the month's heading and on the row's name
  let pn: { rows?: Record<string, string>; months?: Record<string, string> } = {};
  try { pn = JSON.parse(v.plNotes ?? "{}"); } catch { pn = {}; }
  for (const [mi, t] of Object.entries(pn.months ?? {})) if (Number(mi) >= fm) plHead.getCell(3 + Number(mi) - fm).note = t;
  const labels = { sales: "SALES", cos: "COST OF SALES", overheads: "OVERHEADS" } as const;
  for (const s of pl.all.sections) {
    bold(p.addRow(["", labels[s.key]]));
    for (const r of s.rows) { const row = p.addRow([r.code, names.get(r.code) ?? (r.code === LOAN_INTEREST_CODE ? LOAN_INTEREST_NAME : r.code), ...m(r.months), r.total]); if (pn.rows?.[r.code]) row.getCell(2).note = pn.rows[r.code]; }
    for (const e of pl.all.extras.filter(x => x.section === s.key)) p.addRow([e.code, e.label, ...m(e.months), e.total]);
    bold(p.addRow(["", `Total ${labels[s.key].toLowerCase()}`, ...m(s.months), s.total]));
    if (s.key === "cos") bold(p.addRow(["", "Gross profit", ...m(pl.all.gross), pl.all.grossTotal]));
  }
  bold(p.addRow(["", "Net profit before tax", ...m(pl.all.net), pl.all.netTotal]));
  if (pl.all.ct) {
    p.addRow(["2110", "Corporation tax (estimate)", ...Array(12 - fm).fill(null), pl.all.ct.tax]);
    bold(p.addRow(["", "Profit after tax", ...Array(12 - fm).fill(null), pl.all.afterTax]));
  }
  p.columns.forEach((c, i) => { c.width = i === 1 ? 34 : i === 0 ? 10 : 11; if (i >= 2) c.numFmt = MONEY; });
  p.views = [{ state: "frozen", xSplit: 2, ySplit: 3 }];

  // Balance sheet
  const b = wb.addWorksheet("Balance sheet");
  b.addRow([title]).font = { bold: true, size: 13 };
  bold(b.addRow(["", "Start of the year", "Year end"]));
  const row = (g: (typeof ASSETS)[number] | (typeof LIABILITIES)[number] | "capital" | "reserves") => { const r = bs.rows.find(x => x.group === g)!; b.addRow([GROUP_LABELS[g], r.start, r.end]); };
  bold(b.addRow(["ASSETS"]));
  ASSETS.forEach(row);
  b.addRow(["Cash at the bank", bs.cash.start, bs.cash.end]);
  bold(b.addRow(["Total assets", bs.assets.start, bs.assets.end]));
  bold(b.addRow(["LIABILITIES"]));
  LIABILITIES.forEach(row);
  bold(b.addRow(["Total liabilities", bs.liabilities.start, bs.liabilities.end]));
  bold(b.addRow(["NET ASSETS", bs.net.start, bs.net.end]));
  b.addRow([]);
  row("capital"); row("reserves");
  bold(b.addRow(["TOTAL EQUITY", bs.equity.start, bs.equity.end]));
  b.columns.forEach((c, i) => { c.width = i === 0 ? 34 : 16; if (i >= 1) c.numFmt = MONEY; });

  // Actual so far, Purchase tests, Compare: a sheet each
  for (const t of await extraTables(v, { compare: positiveId(req.nextUrl.searchParams.get("compare")) })) {
    const name = t.title.replace(/[\\/?*[\]:]/g, "").slice(0, 31);
    const sh = wb.addWorksheet(wb.getWorksheet(name) ? `${name.slice(0, 28)} 2` : name);
    sh.addRow([title]).font = { bold: true, size: 13 };
    if (t.note) sh.addRow([t.note]);
    bold(sh.addRow(t.head));
    for (const r of t.rows) {
      const row = sh.addRow(r.cells.map(c => (c === null ? null : c)));
      if (r.bold || r.heading) bold(row);
    }
    sh.columns.forEach((c, i) => { c.width = i === 0 ? 48 : 16; if (i >= 1) c.numFmt = MONEY; });
  }

  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const file = `${v.projection.entity.name} projections ${ye} ${v.label}`.replace(/[^\w .()-]+/g, "").slice(0, 120);
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${file}.xlsx"`,
    },
  });
}
