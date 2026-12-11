// Production schedule PDF and Excel (11 Dec 2026): a page (or tab) per day, laid out like PSG's own
// spreadsheet schedules: the show, venue, version and PM, the standing notes, then the day's rows
// with crew numbers under their groups. A day only shows the roles with numbers on it. Made in the
// browser, then downloaded or handed to the server to email.
import ExcelJS from "exceljs";
import { addFooters, autoTable, basePDF, drawHeaderBar, fetchLogoAsset, saveXlsx } from "@/lib/exports";
import { dayTotals, usedColumns, type ScheduleColumn, type ScheduleRow } from "@/lib/scheduleGrid";

type WithAutoTable = ReturnType<typeof basePDF> & { lastAutoTable: { finalY: number } };

export type ScheduleForExport = {
  name: string; venue: string | null; managerName: string | null; version: number; headerNotes: string | null; columns: ScheduleColumn[];
  days: { date: string; noCalls: boolean; label: string | null; rows: ScheduleRow[]; extra: string | null }[];
};

const longDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const tabName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const notesOf = (s: ScheduleForExport) => (s.headerNotes ?? "").split("\n").map(l => l.trim()).filter(Boolean);
const hrs = (h: number) => (h ? (Number.isInteger(h) ? String(h) : h.toFixed(1)) : "");
const NAVY: [number, number, number] = [10, 25, 65];

/** Groups in column order, with how many columns each spans. */
function spans(cols: ScheduleColumn[]) {
  const out: { group: string; span: number }[] = [];
  for (const c of cols) {
    const last = out[out.length - 1];
    if (last && last.group === c.group) last.span++; else out.push({ group: c.group, span: 1 });
  }
  return out;
}

async function buildPdf(productionName: string, s: ScheduleForExport, logoUrl?: string | null) {
  const [logo, prodLogo] = await Promise.all([fetchLogoAsset(), logoUrl ? fetchLogoAsset(logoUrl) : Promise.resolve(null)]);
  const title = `Production schedule V${s.version}`;
  const doc = basePDF(title, undefined, logo, prodLogo ?? undefined) as WithAutoTable;
  const notes = notesOf(s);
  s.days.forEach((day, n) => {
    if (n > 0) { doc.addPage(); drawHeaderBar(doc, title, logo, prodLogo ?? undefined); }
    // The show on the left, the standing notes on the right
    let y = 28;
    doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.text(longDay(day.date), 10, y);
    doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(60, 60, 80);
    const left = [productionName, [s.name, s.venue].filter(Boolean).join(" · "), [`Version ${s.version}`, s.managerName && `Production Manager: ${s.managerName}`].filter(Boolean).join(" · "), day.label && !day.noCalls ? day.label : ""].filter(Boolean) as string[];
    left.forEach((l, i) => doc.text(l, 10, y + 5 + i * 4.2));
    let noteY = 25;
    if (notes.length) {
      doc.setFontSize(7); doc.setTextColor(80, 80, 100);
      for (const l of notes) {
        const lines = doc.splitTextToSize(`• ${l}`, 150);
        doc.text(lines, 137, noteY);
        noteY += lines.length * 3;
      }
    }
    doc.setTextColor(0, 0, 0);
    y = Math.max(y + 5 + left.length * 4.2, noteY) + 3;

    if (day.noCalls) {
      doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(120, 120, 140);
      doc.text(day.label || "No calls", 148.5, y + 30, { align: "center" });
      doc.setTextColor(0, 0, 0); doc.setFont("helvetica", "normal");
      return;
    }

    const cols = usedColumns(day.rows, s.columns);
    const totals = dayTotals(day.rows, s.columns);
    const countW = cols.length ? Math.min(14, Math.max(5.5, (277 - 14 - 55 - 35) / cols.length)) : 9;
    const head = cols.length
      ? [
          [{ content: "", colSpan: 2 }, ...spans(cols).map(g => ({ content: g.group, colSpan: g.span, styles: { halign: "center" as const } })), { content: "" }],
          ["Time", "Action", ...cols.map(c => c.label), "Notes"],
        ]
      : [["Time", "Action", "Notes"]];
    const body = day.rows.filter(r => r.time || r.action || r.note || Object.keys(r.counts).length).map(r => [r.time ?? "", r.action, ...cols.map(c => (r.counts[c.id] != null ? String(r.counts[c.id]) : "")), r.note]);
    const foot = cols.length && totals.peak
      ? [
          [{ content: "People on (most at once)", colSpan: 2, styles: { halign: "right" as const } }, ...cols.map(c => String(totals.byColumn[c.id]?.peak || "")), `${totals.peak} in all`],
          [{ content: "Hours (breaks included)", colSpan: 2, styles: { halign: "right" as const } }, ...cols.map(c => hrs(totals.byColumn[c.id]?.hours ?? 0)), `${hrs(totals.hours)} in all`],
        ]
      : undefined;
    const colStyles: Record<number, { cellWidth?: number; halign?: "center"; fontStyle?: "bold" }> = { 0: { cellWidth: 14, fontStyle: "bold" } };
    cols.forEach((_, i) => { colStyles[i + 2] = { cellWidth: countW, halign: "center" }; });
    autoTable(doc, {
      startY: y,
      head, body, foot,
      showFoot: "lastPage",
      styles: { fontSize: 7.5, cellPadding: 1.1, lineColor: [210, 210, 220], lineWidth: 0.1, overflow: "linebreak" },
      headStyles: { fillColor: NAVY, fontSize: 6.5, halign: "center", valign: "middle" },
      footStyles: { fillColor: [235, 237, 245], textColor: [30, 30, 50], fontSize: 7, fontStyle: "bold" },
      columnStyles: colStyles,
      // A row with a time starts a new block: shaded, so the day reads in chunks
      didParseCell: d => {
        if (d.section === "body" && (d.row.raw as string[])[0]) d.cell.styles.fillColor = [244, 245, 250];
        if (d.section === "foot" && d.column.index >= 2 && d.column.index < 2 + cols.length) d.cell.styles.halign = "center";
        if (d.section === "body" && d.column.index >= 2 && d.column.index < 2 + cols.length && String(d.cell.raw).startsWith("-")) d.cell.styles.textColor = [200, 30, 30];
      },
      margin: { left: 10, right: 10, top: 25 },
      // A long day runs onto another page: that page gets the bar too
      didDrawPage: d => { if (d.pageNumber > 1) drawHeaderBar(doc, title, logo, prodLogo ?? undefined); },
    });
    if (day.extra?.trim()) {
      let ey = doc.lastAutoTable.finalY + 6;
      if (ey > 185) { doc.addPage(); drawHeaderBar(doc, title, logo, prodLogo ?? undefined); ey = 30; }
      doc.setFont("helvetica", "bold"); doc.setFontSize(9); doc.text("Also on the day", 10, ey);
      doc.setFont("helvetica", "normal"); doc.setFontSize(8);
      doc.text(doc.splitTextToSize(day.extra.trim(), 277), 10, ey + 4.5);
    }
  });
  addFooters(doc);
  return doc;
}

const fileBase = (productionName: string, s: ScheduleForExport, one?: string) =>
  `production-schedule-${productionName}-${s.name}-v${s.version}${one ? `-${one}` : ""}`.replace(/[^A-Za-z0-9.-]+/g, "-").replace(/-+/g, "-").toLowerCase();

export async function downloadSchedulePDF(productionName: string, s: ScheduleForExport, logoUrl?: string | null) {
  const one = s.days.length === 1 ? s.days[0].date : undefined;
  (await buildPdf(productionName, s, logoUrl)).save(`${fileBase(productionName, s, one)}.pdf`);
}
/** The whole schedule as a base64 PDF, for emailing. */
export async function schedulePdfBase64(productionName: string, s: ScheduleForExport, logoUrl?: string | null) {
  const uri = (await buildPdf(productionName, s, logoUrl)).output("datauristring");
  return uri.slice(uri.indexOf(",") + 1);
}

// ── Excel: an info tab, then a tab per day in the same layout as PSG's spreadsheet ──

const thin = { style: "thin" as const, color: { argb: "FFBFC3D0" } };
const box = { top: thin, left: thin, bottom: thin, right: thin };

export async function downloadScheduleXLSX(productionName: string, s: ScheduleForExport) {
  const wb = new ExcelJS.Workbook();
  const info = wb.addWorksheet("INFO SHEET");
  info.getColumn(2).width = 22; info.getColumn(3).width = 50;
  [["Production Title", productionName], ["Venue", s.venue ?? ""], [], ["Schedule", s.name], ["Schedule Version", `V ${s.version}.0`], ["Production Manager", s.managerName ?? ""]]
    .forEach((r, i) => { if (r.length) { info.getCell(i + 3, 2).value = r[0]; info.getCell(i + 3, 2).font = { bold: true, name: "Arial" }; info.getCell(i + 3, 3).value = r[1]; } });

  const used = new Set<string>();
  for (const day of s.days) {
    let name = tabName(day.date).slice(0, 31);
    for (let i = 2; used.has(name); i++) name = `${tabName(day.date)} (${i})`.slice(0, 31);
    used.add(name);
    const ws = wb.addWorksheet(name, { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
    const cols = day.noCalls ? [] : usedColumns(day.rows, s.columns);
    const last = 3 + cols.length + 1; // B time, C action, then roles, then notes
    ws.getColumn(1).width = 3; ws.getColumn(2).width = 22; ws.getColumn(3).width = 60;
    cols.forEach((_, i) => { ws.getColumn(4 + i).width = 7; });
    ws.getColumn(last).width = 40;

    const head: [string, string][] = [[productionName, ""], [s.name, ""], [s.venue ?? "", ""], ["PRODUCTION SCHEDULE", `V ${s.version}.0`], ["PRODUCTION MANAGER", s.managerName ?? ""]];
    head.forEach(([a, b], i) => {
      ws.getCell(2 + i, 2).value = a; ws.getCell(2 + i, 3).value = b;
      ws.getCell(2 + i, 2).font = { bold: i === 0 || i >= 3, name: "Arial", size: i === 0 ? 12 : 10 };
    });
    // Standing notes beside the header, across the role columns
    notesOf(s).slice(0, 6).forEach((l, i) => {
      if (last > 4) ws.mergeCells(2 + i, 4, 2 + i, last);
      const c = ws.getCell(2 + i, 4); c.value = l; c.font = { name: "Arial", size: 8, italic: true }; c.alignment = { wrapText: true, vertical: "top" };
    });

    const groupRow = 8, labelRow = 9;
    ws.getCell(groupRow, 2).value = "Date / Time"; ws.getCell(groupRow, 3).value = "Action";
    ws.mergeCells(groupRow, 2, labelRow, 2); ws.mergeCells(groupRow, 3, labelRow, 3);
    let colNo = 4;
    for (const g of spans(cols)) {
      ws.getCell(groupRow, colNo).value = g.group;
      if (g.span > 1) ws.mergeCells(groupRow, colNo, groupRow, colNo + g.span - 1);
      colNo += g.span;
    }
    cols.forEach((c, i) => { ws.getCell(labelRow, 4 + i).value = c.label; });
    ws.getCell(groupRow, last).value = "Notes"; ws.mergeCells(groupRow, last, labelRow, last);
    for (const r of [groupRow, labelRow]) for (let c = 2; c <= last; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { bold: true, name: "Arial", size: 9, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A1941" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = box;
    }
    ws.getRow(labelRow).height = 28;

    let row = 10;
    const dateCell = ws.getCell(row, 2);
    dateCell.value = longDay(day.date) + (day.label ? ` - ${day.label}` : "");
    dateCell.font = { bold: true, name: "Arial", size: 11 };
    row += 2;
    if (day.noCalls) {
      ws.getCell(row, 3).value = (day.label || "No calls").toUpperCase();
      ws.getCell(row, 3).font = { bold: true, name: "Arial" };
    } else {
      for (const r of day.rows) {
        if (r.time && row > 12) row++; // a gap before each new time, as on the spreadsheet
        const t = ws.getCell(row, 2); t.value = r.time ?? ""; t.font = { bold: true, name: "Arial", size: 10 };
        ws.getCell(row, 3).value = r.action;
        cols.forEach((c, i) => { const n = r.counts[c.id]; const cell = ws.getCell(row, 4 + i); if (n != null) { cell.value = n; if (n < 0) cell.font = { color: { argb: "FFC81E1E" }, name: "Arial" }; } cell.alignment = { horizontal: "center" }; });
        ws.getCell(row, last).value = r.note || null;
        row++;
      }
      const totals = dayTotals(day.rows, s.columns);
      if (cols.length && totals.peak) {
        row++;
        for (const [label, pick] of [["People on (most at once)", (id: string) => totals.byColumn[id]?.peak || null], ["Hours (breaks included)", (id: string) => totals.byColumn[id]?.hours || null]] as const) {
          ws.getCell(row, 3).value = label; ws.getCell(row, 3).font = { bold: true, name: "Arial", size: 9 }; ws.getCell(row, 3).alignment = { horizontal: "right" };
          cols.forEach((c, i) => { const cell = ws.getCell(row, 4 + i); cell.value = pick(c.id); cell.alignment = { horizontal: "center" }; cell.font = { bold: true, name: "Arial", size: 9 }; });
          row++;
        }
      }
    }
    if (day.extra?.trim()) {
      row++;
      for (const l of day.extra.trim().split("\n")) { ws.getCell(row, 3).value = l; row++; }
    }
    ws.views = [{ state: "frozen", ySplit: labelRow, xSplit: 3 }];
  }
  await saveXlsx(wb, `${fileBase(productionName, s)}.xlsx`);
}
